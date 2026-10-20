package local.moneymate.service;

import local.moneymate.dto.UploadMapping;
import local.moneymate.exception.ApiException;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStreamReader;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeFormatterBuilder;
import java.time.format.DateTimeParseException;
import java.time.format.ResolverStyle;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

@Component
public class CsvTransactionParser {
    private static final List<DateTimeFormatter> DATE_FORMATS = List.of(
            DateTimeFormatter.ISO_LOCAL_DATE,
            DateTimeFormatter.ISO_DATE_TIME,
            DateTimeFormatter.ISO_OFFSET_DATE_TIME,
            dateFormat("d/M/uuuu"),
            dateFormat("d/M/uu"),
            dateFormat("d-M-uuuu"),
            dateFormat("d-M-uu"),
            dateFormat("d.M.uuuu"),
            dateFormat("uuuu/M/d"),
            dateFormat("d-MMM-uuuu"),
            dateFormat("d-MMM-uu"),
            dateFormat("d MMM uuuu"),
            dateFormat("d MMMM uuuu"),
            dateFormat("MMM d, uuuu"),
            dateFormat("MMMM d, uuuu"),
            dateFormat("MMM d uuuu"),
            dateFormat("MMMM d uuuu"),
            dateFormat("M/d/uuuu"),
            dateFormat("M/d/uuuu h:mm a"),
            dateFormat("M/d/uuuu h:mm:ss a"),
            dateFormat("d/M/uuuu H:mm"),
            dateFormat("d/M/uuuu H:mm:ss"));

    private static DateTimeFormatter dateFormat(String pattern) {
        return new DateTimeFormatterBuilder()
                .parseCaseInsensitive()
                .appendPattern(pattern)
                .toFormatter(Locale.ENGLISH)
                .withResolverStyle(ResolverStyle.STRICT);
    }

    public List<ParsedTransaction> parse(MultipartFile file, UploadMapping mapping) {
        if (file == null || file.isEmpty()) {
            throw badRequest("Choose a non-empty CSV file");
        }
        if (file.getOriginalFilename() == null
                || !file.getOriginalFilename().toLowerCase(Locale.ROOT).endsWith(".csv")) {
            throw badRequest("Upload a .csv file");
        }

        try (CSVParser parser = CSVFormat.DEFAULT.builder()
                .setIgnoreEmptyLines(true)
                .setTrim(true)
                .build()
                .parse(new InputStreamReader(file.getInputStream(), StandardCharsets.UTF_8))) {
            List<ParsedTransaction> rows = new ArrayList<>();
            List<String> rowIssues = new ArrayList<>();
            Columns columns = null;
            for (CSVRecord record : parser) {
                if (isHeaderRow(record, mapping)) {
                    List<String> headers = new ArrayList<>();
                    record.forEach(header -> headers.add(header.replace("\uFEFF", "").trim()));
                    Map<String, Integer> headerIndex = java.util.stream.IntStream.range(0, headers.size())
                            .boxed()
                            .collect(Collectors.toMap(index -> normalizeHeader(headers.get(index)),
                                    Function.identity(), (first, next) -> first));
                    columns = columns(headerIndex, mapping);
                    continue;
                }
                if (columns == null) continue;

                if (record.size() != columns.headerSize()) {
                    rowIssues.add("Row " + record.getRecordNumber()
                            + " has a different number of columns than the header");
                    continue;
                }
                String rawDate = value(record, columns.date());
                LocalDate date = tryParseDate(rawDate);
                if (date == null) {
                    String description = value(record, columns.description());
                    if (hasAmount(record, columns)
                            || (!description.isBlank() && !isSupplementalStatementRow(rawDate, description))) {
                        rowIssues.add("Row " + record.getRecordNumber() + " has invalid date '"
                                + rawDate + "' (use yyyy-MM-dd, dd/MM/yyyy, or Oct 12, 2026)"
                                + (description.isBlank() ? "" : " for '" + description + "'"));
                    }
                    continue;
                }
                String description = value(record, columns.description());
                boolean hasRowIssue = false;
                if (description.isBlank()) {
                    rowIssues.add("Row " + record.getRecordNumber() + " is missing a description/payee");
                    hasRowIssue = true;
                }
                if (description.length() > 500) {
                    rowIssues.add("Row " + record.getRecordNumber()
                            + " has a description longer than 500 characters");
                    hasRowIssue = true;
                }
                if (!hasAmount(record, columns)) {
                    rowIssues.add("Row " + record.getRecordNumber() + " is missing an amount");
                    hasRowIssue = true;
                }
                if (hasRowIssue) continue;
                BigDecimal amount;
                try {
                    amount = parseAmount(record, columns);
                } catch (ApiException error) {
                    rowIssues.add(error.getMessage());
                    continue;
                }
                rows.add(new ParsedTransaction(date, description, amount, direction(record, columns)));
                if (rows.size() > 1000) throw badRequest("CSV may contain at most 1,000 data rows");
            }
            if (columns == null) throw badRequest("CSV must contain a transaction table header");
            if (!rowIssues.isEmpty()) {
                String details = rowIssues.stream().limit(10).collect(Collectors.joining("; "));
                if (rowIssues.size() > 10) details += "; and " + (rowIssues.size() - 10) + " more row(s)";
                throw badRequest("The statement has rows that need correction before import. "
                        + details + ". Correct those rows in the CSV and upload it again.");
            }
            if (rows.isEmpty()) throw badRequest("CSV contains no transaction rows");
            return rows;
        } catch (IOException error) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Could not read CSV file: " + error.getMessage());
        }
    }

    private Columns columns(Map<String, Integer> headers, UploadMapping mapping) {
        int date = resolveOptional(headers, mapping == null ? null : mapping.dateColumn(),
                "date", "txn date", "transaction date", "date of transaction",
                "value date", "posting date", "posted date", "trans date");
        if (date < 0) {
            throw badRequest("CSV is missing a date column. Add a date column such as Date, "
                    + "Transaction Date, Posting Date or Value Date, then upload the file again.");
        }
        int description = resolve(headers, mapping == null ? null : mapping.descriptionColumn(),
                "description", "narration", "particulars", "details", "transaction details",
                "transaction name", "merchant name", "merchant", "payee", "recipient",
                "beneficiary", "party", "party name", "counterparty", "name",
                "transaction remarks", "remarks");
        int amount = resolveOptional(headers, mapping == null ? null : mapping.amountColumn(),
                "amount", "transaction amount", "total amount", "transaction value",
                "amount (inr)", "amt");
        int debit = resolveOptional(headers, mapping == null ? null : mapping.debitColumn(),
                "debit", "debit amount", "debit amt", "withdrawal", "withdrawals",
                "withdrawal amount", "withdrawal amt", "dr");
        int credit = resolveOptional(headers, mapping == null ? null : mapping.creditColumn(),
                "credit", "credit amount", "credit amt", "deposit", "deposits",
                "deposit amount", "deposit amt", "cr");
        int direction = resolveOptional(headers, mapping == null ? null : mapping.directionColumn(),
                "transaction type", "transaction direction", "direction", "debit credit",
                "credit debit", "dr cr", "cr dr");
        if (description < 0 || (amount < 0 && debit < 0 && credit < 0)) {
            throw badRequest("Could not detect description and amount/debit/credit columns. "
                    + "Choose the columns manually and retry.");
        }
        return new Columns(date, description, amount, debit, credit, direction, headers.size());
    }

    private int resolve(Map<String, Integer> headers, String requested, String... aliases) {
        int result = resolveOptional(headers, requested, aliases);
        if (result < 0) throw badRequest("Required CSV column is missing: " + aliases[0]);
        return result;
    }

    private int resolveOptional(Map<String, Integer> headers, String requested, String... aliases) {
        if (requested != null && !requested.isBlank()) {
            Integer index = headers.get(normalizeHeader(requested));
            if (index == null) throw badRequest("Selected CSV column was not found: " + requested);
            return index;
        }
        for (String alias : aliases) {
            Integer index = headers.get(normalizeHeader(alias));
            if (index != null) return index;
        }
        return -1;
    }

    private LocalDate tryParseDate(String raw) {
        if (raw.isBlank()) return null;
        String normalized = raw.trim().replaceAll("(?i)\\bSept\\b", "Sep");
        for (DateTimeFormatter formatter : DATE_FORMATS) {
            try {
                return LocalDate.from(formatter.parse(normalized));
            } catch (DateTimeParseException ignored) {
                // Continue through the explicitly supported bank date formats.
            }
        }
        return null;
    }

    private boolean isHeaderRow(CSVRecord record, UploadMapping mapping) {
        List<String> headers = new ArrayList<>();
        record.forEach(header -> headers.add(normalizeHeader(header.replace("\uFEFF", ""))));
        boolean hasDate = hasHeader(headers, mapping == null ? null : mapping.dateColumn(),
                "date", "txn date", "transaction date", "date of transaction",
                "value date", "posting date", "posted date", "trans date");
        boolean hasDescription = hasHeader(headers, mapping == null ? null : mapping.descriptionColumn(),
                "description", "narration", "particulars", "details", "transaction details",
                "transaction name", "merchant name", "merchant", "payee", "recipient",
                "beneficiary", "party", "party name", "counterparty", "name",
                "transaction remarks", "remarks");
        boolean hasAmount = hasHeader(headers, mapping == null ? null : mapping.amountColumn(),
                        "amount", "transaction amount", "total amount", "transaction value",
                        "amount (inr)", "amt")
                || hasHeader(headers, mapping == null ? null : mapping.debitColumn(),
                        "debit", "debit amount", "debit amt", "withdrawal", "withdrawals",
                        "withdrawal amount", "withdrawal amt", "dr")
                || hasHeader(headers, mapping == null ? null : mapping.creditColumn(),
                        "credit", "credit amount", "credit amt", "deposit", "deposits",
                        "deposit amount", "deposit amt", "cr");
        return (hasDate && hasDescription) || (hasDate && hasAmount)
                || (hasDescription && hasAmount);
    }

    private boolean hasHeader(List<String> headers, String requested, String... aliases) {
        if (requested != null && !requested.isBlank()) {
            return headers.contains(normalizeHeader(requested));
        }
        for (String alias : aliases) {
            if (headers.contains(normalizeHeader(alias))) return true;
        }
        return false;
    }

    private boolean hasAmount(CSVRecord record, Columns columns) {
        return !value(record, columns.amount()).isBlank()
                || !value(record, columns.debit()).isBlank()
                || !value(record, columns.credit()).isBlank();
    }

    private boolean isSupplementalStatementRow(String rawDate, String description) {
        return description.matches("(?is)^(?:upi txn id|note:|transaction id:|utr:|paid via\\b|remarks:).*")
                || rawDate.matches("(?i)^\\d{1,2}:\\d{2}(?::\\d{2})?\\s*(?:am|pm)?$")
                && description.matches("(?is)^(?:upi txn id|transaction id:|utr:).*");
    }

    private BigDecimal parseAmount(CSVRecord record, Columns columns) {
        String raw = columns.amount() >= 0 ? value(record, columns.amount()) : "";
        if (raw.isBlank()) raw = value(record, columns.debit());
        if (raw.isBlank()) raw = value(record, columns.credit());
        if (raw.isBlank()) throw badRequest("Transaction amount is missing on CSV row " + record.getRecordNumber());
        try {
            BigDecimal amount = decimalAmount(raw);
            if (amount.signum() == 0) {
                String debit = value(record, columns.debit());
                String credit = value(record, columns.credit());
                if (!debit.isBlank() && decimalAmount(debit).signum() > 0) {
                    amount = decimalAmount(debit);
                } else if (!credit.isBlank() && decimalAmount(credit).signum() > 0) {
                    amount = decimalAmount(credit);
                }
            }
            return amount;
        } catch (NumberFormatException error) {
            throw badRequest("Invalid amount '" + raw + "' on CSV row " + record.getRecordNumber());
        }
    }

    private String direction(CSVRecord record, Columns columns) {
        String rawDirection = value(record, columns.direction()).trim().toLowerCase(Locale.ROOT);
        if (rawDirection.matches("credit|cr|deposit|received|incoming|in")) return "income";
        if (rawDirection.matches("debit|dr|withdrawal|paid|outgoing|out")) return "expense";
        String credit = value(record, columns.credit());
        String debit = value(record, columns.debit());
        if (!debit.isBlank() && decimalAmount(debit).signum() > 0) return "expense";
        if (!credit.isBlank() && decimalAmount(credit).signum() > 0) return "income";
        if (columns.amount() >= 0) {
            String rawAmount = value(record, columns.amount()).trim();
            if (rawAmount.startsWith("-") || (rawAmount.startsWith("(") && rawAmount.endsWith(")"))) return "expense";
        }
        String description = value(record, columns.description());
        return description.matches("(?is).*(?:salary|payroll|income|refund|cashback|dividend|interest|stipend|pension|deposit|credited|credit[-_\\s]+in).*")
                ? "income" : "expense";
    }

    private BigDecimal decimalAmount(String raw) {
        String normalized = raw.replace("₹", "").replaceAll("(?i)\\bINR\\b|Rs\\.?\\s*", "")
                .replace(",", "").replaceAll("\\s", "").replace("(", "-").replace(")", "");
        return new BigDecimal(normalized).abs().setScale(2, java.math.RoundingMode.HALF_UP);
    }

    private String value(CSVRecord record, int index) {
        return index < 0 ? "" : record.get(index).trim();
    }

    private static String normalizeHeader(String header) {
        return header.toLowerCase(Locale.ROOT).replaceAll("[_\\-]+", " ")
                .replaceAll("\\s+", " ").trim();
    }

    private ApiException badRequest(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, message);
    }

    public record ParsedTransaction(LocalDate date, String description, BigDecimal amount, String direction) {
        public ParsedTransaction(LocalDate date, String description, BigDecimal amount) {
            this(date, description, amount, "expense");
        }
    }
    private record Columns(int date, int description, int amount, int debit, int credit,
                           int direction, int headerSize) {}
}
