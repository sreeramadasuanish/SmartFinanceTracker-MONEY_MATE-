package local.moneymate.service;

import local.moneymate.dto.*;
import local.moneymate.entity.*;
import local.moneymate.exception.ApiException;
import local.moneymate.repository.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

@Service
public class TransactionService {
    private final TransactionRepository transactions;
    private final UserRepository users;
    private final CategoryRepository categories;
    private final CsvTransactionParser csvParser;
    private final MlPredictionClient mlClient;
    private final UserPayeeRuleRepository payeeRules;

    public TransactionService(TransactionRepository transactions, UserRepository users,
                              CategoryRepository categories, CsvTransactionParser csvParser,
                              MlPredictionClient mlClient, UserPayeeRuleRepository payeeRules) {
        this.transactions = transactions; this.users = users; this.categories = categories;
        this.csvParser = csvParser; this.mlClient = mlClient; this.payeeRules = payeeRules;
    }

    @Transactional
    public UploadResponse upload(MultipartFile file, Long userId, UploadMapping mapping) {
        return upload(file, userId, mapping, false);
    }

    @Transactional
    public UploadResponse upload(MultipartFile file, Long userId, UploadMapping mapping, boolean allowDuplicates) {
        User user = requireUser(userId);
        List<CsvTransactionParser.ParsedTransaction> parsed = csvParser.parse(file, mapping);
        List<String> hashes = parsed.stream()
                .flatMap(row -> java.util.stream.Stream.of(
                        dedupeHash(user.getId(), row), legacyDedupeHash(user.getId(), row)))
                .distinct().toList();
        List<Transaction> existing = transactions.findAllByDedupeHashIn(hashes);
        Set<String> existingHashes = new HashSet<>(existing.stream()
                .map(Transaction::getDedupeHash).toList());
        java.util.Map<String, String> existingDirections = existing.stream()
                .collect(java.util.stream.Collectors.toMap(
                        Transaction::getDedupeHash, Transaction::getDirection, (first, next) -> first));
        Set<String> hashesSeenInUpload = new HashSet<>();
        List<CsvTransactionParser.ParsedTransaction> freshRows = new java.util.ArrayList<>();
        List<String> freshHashes = new java.util.ArrayList<>();
        int skippedDuplicates = 0;
        for (int index = 0; index < parsed.size(); index++) {
            var row = parsed.get(index);
            String hash = dedupeHash(user.getId(), row);
            String legacyHash = legacyDedupeHash(user.getId(), row);
            boolean duplicate = existingHashes.contains(hash)
                    || row.direction().equalsIgnoreCase(existingDirections.getOrDefault(legacyHash, ""));
            boolean repeatedInUpload = !hashesSeenInUpload.add(hash);
            if (!allowDuplicates && (duplicate || repeatedInUpload)) {
                skippedDuplicates++;
                continue;
            }
            freshRows.add(parsed.get(index));
            freshHashes.add(allowDuplicates && (duplicate || repeatedInUpload)
                    ? sha256(hash + "\\nmanual-duplicate\\n" + java.util.UUID.randomUUID()) : hash);
        }
        if (freshRows.isEmpty()) {
            return new UploadResponse(0, skippedDuplicates, List.of());
        }
        List<MlPredictionClient.Input> input = new java.util.ArrayList<>();
        List<String> payeeKeys = freshRows.stream().map(row -> PayeeNormalizer.normalizePayee(row.description()))
                .filter(key -> !key.isBlank()).distinct().toList();
        java.util.Map<String, UserPayeeRule> memories = payeeKeys.isEmpty() ? java.util.Map.of()
                : payeeRules.findAllByUser_IdAndPayeeKeyIn(user.getId(), payeeKeys).stream()
                .collect(java.util.stream.Collectors.toMap(UserPayeeRule::getPayeeKey, rule -> rule));
        for (int index = 0; index < freshRows.size(); index++) {
            var row = freshRows.get(index);
            String key = PayeeNormalizer.normalizePayee(row.description());
            UserPayeeRule memory = memories.get(key);
            if (!"income".equalsIgnoreCase(row.direction()) && memory == null) {
                input.add(new MlPredictionClient.Input(row.description(), row.amount(), row.date()));
            }
        }
        List<MlPredictionClient.Prediction> predictions = input.isEmpty()
                ? List.of() : mlClient.predict(input);
        List<Transaction> saved = new java.util.ArrayList<>(freshRows.size());
        int predictionIndex = 0;
        for (int index = 0; index < freshRows.size(); index++) {
            var row = freshRows.get(index);
            Category category;
            TransactionStatus status;
            String cleaned;
            BigDecimal confidence;
            String source;
            if ("income".equalsIgnoreCase(row.direction())) {
                category = categories.findByNameIgnoreCase("Income").orElse(null);
                status = TransactionStatus.AUTO;
                cleaned = row.description();
                confidence = BigDecimal.ONE;
                source = "model";
            } else {
                UserPayeeRule memory = memories.get(PayeeNormalizer.normalizePayee(row.description()));
                if (memory != null) {
                    category = memory.getCategory();
                    cleaned = row.description();
                    if (memory.getTimesConfirmed() >= 1) {
                        status = TransactionStatus.AUTO;
                        confidence = BigDecimal.ONE;
                        source = "remembered";
                    } else {
                        status = TransactionStatus.UNVERIFIED;
                        confidence = new BigDecimal("0.7000");
                        source = "suggested";
                    }
                } else {
                    var prediction = predictions.get(predictionIndex++);
                    status = parseStatus(prediction.status());
                    category = categories.findByNameIgnoreCase(prediction.category()).orElse(null);
                    if (category == null) status = TransactionStatus.UNVERIFIED;
                    cleaned = prediction.cleaned_description() == null
                            ? row.description() : prediction.cleaned_description();
                    confidence = prediction.confidence() == null
                            ? BigDecimal.ZERO : prediction.confidence().max(BigDecimal.ZERO).min(BigDecimal.ONE);
                    source = "model";
                }
            }
            saved.add(new Transaction(user, row.description(), cleaned, row.amount(), row.direction(), row.date(),
                    category, confidence, status, freshHashes.get(index), source));
        }
        return new UploadResponse(saved.size(), skippedDuplicates,
                transactions.saveAll(saved).stream().map(TransactionResponse::from).toList());
    }

    @Transactional(readOnly = true)
    public List<TransactionResponse> list(Long userId) {
        return transactions.findAllByUser_IdOrderByTxnDateDescIdDesc(requireUserId(userId))
                .stream().map(TransactionResponse::from).toList();
    }

    @Transactional(readOnly = true)
    public List<TransactionResponse> reviewQueue(Long userId) {
        Long id = requireUserId(userId);
        // Medium-confidence predictions already have a category suggestion and
        // remain editable from History. Reserve Review for transactions that
        // the model could not verify.
        return transactions.findAllByUser_IdAndStatusOrderByTxnDateDesc(id, TransactionStatus.UNVERIFIED)
                .stream().map(TransactionResponse::from).toList();
    }

    @Transactional
    public ReviewClearResponse clearReviewQueue(Long userId) {
        Long id = requireUserId(userId);
        List<Transaction> pending = transactions.findAllByUser_IdAndStatusOrderByTxnDateDesc(
                id, TransactionStatus.UNVERIFIED);
        if (pending.isEmpty()) return new ReviewClearResponse(0);
        Category fallback = categories.findByNameIgnoreCase("Other")
                .orElseThrow(() -> new ApiException(HttpStatus.INTERNAL_SERVER_ERROR,
                        "Default category is unavailable"));
        pending.forEach(transaction -> {
            boolean hadSuggestedCategory = transaction.getCategory() != null;
            transaction.confirmSuggestion(fallback);
            if (hadSuggestedCategory) {
                remember(transaction.getUserId(), transaction.getRawDescription(), transaction.getCategory());
            }
        });
        transactions.saveAll(pending);
        return new ReviewClearResponse(pending.size());
    }

    @Transactional
    public TransactionResponse correct(Long transactionId, Long categoryId, Long userId) {
        Transaction transaction = transactions.findById(transactionId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Transaction not found"));
        if (!transaction.getUserId().equals(requireUserId(userId))) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Transaction not found");
        }
        Category category = categories.findById(categoryId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Category not found"));
        transaction.correct(category);
        remember(transaction.getUserId(), transaction.getRawDescription(), category);
        String key = PayeeNormalizer.normalizePayee(transaction.getRawDescription());
        if (!key.isBlank()) {
            List<Transaction> matching = transactions.findAllByUser_IdAndStatusOrderByTxnDateDesc(
                    transaction.getUserId(), TransactionStatus.UNVERIFIED);
            for (Transaction candidate : matching) {
                if (!candidate.getId().equals(transaction.getId())
                        && PayeeNormalizer.normalizePayee(candidate.getRawDescription()).equals(key)) {
                    candidate.correct(category);
                }
            }
        }
        return TransactionResponse.from(transaction);
    }

    @Transactional
    public void delete(Long transactionId, Long userId) {
        Transaction transaction = transactions.findById(transactionId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Transaction not found"));
        if (!transaction.getUserId().equals(requireUserId(userId)))
            throw new ApiException(HttpStatus.NOT_FOUND, "Transaction not found");
        transactions.delete(transaction);
    }

    private void remember(Long userId, String description, Category category) {
        String key = PayeeNormalizer.normalizePayee(description);
        if (key.isBlank()) return;
        UserPayeeRule rule = payeeRules.findByUser_IdAndPayeeKey(userId, key).orElse(null);
        if (rule == null) {
            User user = requireUser(userId);
            payeeRules.save(new UserPayeeRule(user, key, category));
        } else {
            rule.confirm(category);
            payeeRules.save(rule);
        }
    }

    @Transactional(readOnly = true)
    public InsightResponse insights(Long requestedUserId, String requestedMonth) {
        Long userId = requireUserId(requestedUserId);
        List<String> availableMonths = transactions.availableMonths(userId);
        YearMonth selectedMonth = parseMonth(requestedMonth);
        if (selectedMonth == null && !availableMonths.isEmpty()) {
            selectedMonth = YearMonth.parse(availableMonths.get(0));
        }
        if (selectedMonth == null) {
            return new InsightResponse(List.of(), List.of(), BigDecimal.ZERO, BigDecimal.ZERO,
                    availableMonths, null);
        }
        LocalDate monthStart = selectedMonth.atDay(1);
        LocalDate monthEnd = monthStart.plusMonths(1);
        LocalDate trendStart = monthStart.minusMonths(11);
        List<InsightResponse.CategoryTotal> categoryTotals =
                transactions.categoryTotals(userId, monthStart, monthEnd)
                .stream().map(row -> new InsightResponse.CategoryTotal((String) row[0], (BigDecimal) row[1]))
                .toList();
        List<InsightResponse.MonthlyTotal> monthly = transactions.monthlyTotals(
                        userId, trendStart, monthEnd)
                .stream().map(row -> new InsightResponse.MonthlyTotal((String) row[0], (BigDecimal) row[1]))
                .toList();
        BigDecimal total = transactions.totalAmount(userId, monthStart, monthEnd);
        BigDecimal income = transactions.totalIncome(userId, monthStart, monthEnd);
        return new InsightResponse(categoryTotals, monthly,
                total == null ? BigDecimal.ZERO : total,
                income == null ? BigDecimal.ZERO : income, availableMonths,
                selectedMonth.toString());
    }

    private YearMonth parseMonth(String month) {
        if (month == null || month.isBlank()) return null;
        try {
            YearMonth parsed = YearMonth.parse(month);
            if (!parsed.toString().equals(month)) throw new DateTimeParseException("Invalid month", month, 0);
            return parsed;
        } catch (DateTimeParseException error) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "month must use YYYY-MM format");
        }
    }

    private String dedupeHash(Long userId, CsvTransactionParser.ParsedTransaction row) {
        String value = userId + "\n" + row.date() + "\n" + row.description()
                + "\n" + row.amount().setScale(2, java.math.RoundingMode.HALF_UP).toPlainString()
                + "\n" + row.direction();
        return sha256(value);
    }

    private String legacyDedupeHash(Long userId, CsvTransactionParser.ParsedTransaction row) {
        String value = userId + "\n" + row.date() + "\n" + row.description()
                + "\n" + row.amount().setScale(2, java.math.RoundingMode.HALF_UP).toPlainString();
        return sha256(value);
    }

    private String sha256(String value) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8));
            return java.util.HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException("SHA-256 is not available", error);
        }
    }

    private User requireUser(Long userId) {
        return users.findById(requireUserId(userId))
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "User not found"));
    }

    private Long requireUserId(Long userId) {
        if (userId == null) throw new ApiException(HttpStatus.UNAUTHORIZED, "Sign in to continue.");
        return userId;
    }

    private TransactionStatus parseStatus(String status) {
        try {
            return TransactionStatus.valueOf(status.toUpperCase(java.util.Locale.ROOT));
        } catch (NullPointerException | IllegalArgumentException error) {
            throw new ApiException(HttpStatus.BAD_GATEWAY, "ML service returned an invalid status");
        }
    }
}
