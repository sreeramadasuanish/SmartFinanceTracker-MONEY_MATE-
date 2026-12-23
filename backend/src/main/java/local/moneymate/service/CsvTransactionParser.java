package local.moneymate.service;

import local.moneymate.dto.UploadMapping;
import local.moneymate.exception.ApiException;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.ss.usermodel.WorkbookFactory;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.commons.csv.CSVPrinter;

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
import java.io.StringWriter;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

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
            throw badRequest("Choose a non-empty CSV, Excel, or PDF statement");
        }
        String filename = file.getOriginalFilename() == null ? "" : file.getOriginalFilename().toLowerCase(Locale.ROOT);
        if (filename.endsWith(".xlsx") || filename.endsWith(".xls")) file = excelAsCsv(file);
        else if (filename.endsWith(".pdf")) file = pdfAsCsv(file);
        else if (!filename.endsWith(".csv")) throw badRequest("Upload a .csv, .xls, .xlsx or text-based .pdf statement");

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
                    // Statement exports often append prose disclaimers after the table.
                    // Ignore those lines, but still report malformed transaction-shaped rows.
                    String rowDate = value(record, columns.date());
                    String rowDescription = value(record, columns.description());
                    if (tryParseDate(rowDate) != null || hasAmount(record, columns)
                            || (!rowDescription.isBlank() && !isSupplementalStatementRow(rowDate, rowDescription))) {
                        rowIssues.add("Row " + record.getRecordNumber()
                                + " has a different number of columns than the header");
                    }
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
            if (columns == null) throw badRequest("Could not find a transaction table header in this statement. Excel/PDF layouts vary; export it as CSV or map the required columns.");
            if (!rowIssues.isEmpty()) {
                String details = rowIssues.stream().limit(10).collect(Collectors.joining("; "));
                if (rowIssues.size() > 10) details += "; and " + (rowIssues.size() - 10) + " more row(s)";
                throw badRequest("The statement has rows that need correction before import. "
                        + details + ". Correct those rows in the CSV and upload it again.");
            }
            if (rows.isEmpty()) throw badRequest("No transaction rows were found in this statement");
            return rows;
        } catch (IOException error) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Could not read statement file: " + error.getMessage());
        }
    }

    private MultipartFile excelAsCsv(MultipartFile file) {
        try (var input = file.getInputStream(); Workbook workbook = WorkbookFactory.create(input)) {
            FormulaEvaluator evaluator = workbook.getCreationHelper().createFormulaEvaluator();
            DataFormatter formatter = new DataFormatter(Locale.ROOT);
            Sheet sheet = findTransactionSheet(workbook, formatter, evaluator);
            if (sheet == null) throw badRequest("Could not find a transaction table in the Excel workbook. Look for columns such as Date, Transaction Details, and Amount.");
            StringWriter text = new StringWriter();
            try (CSVPrinter printer = new CSVPrinter(text, CSVFormat.DEFAULT)) {
                for (Row row : sheet) {
                    List<String> cells = new ArrayList<>();
                    for (int i = 0; i < row.getLastCellNum(); i++) {
                        Cell cell = row.getCell(i, Row.MissingCellPolicy.RETURN_BLANK_AS_NULL);
                        cells.add(cell == null ? "" : formatter.formatCellValue(cell, evaluator));
                    }
                    printer.printRecord(cells);
                }
            }
            return asMultipart(file.getOriginalFilename() + ".csv", text.toString());
        } catch (ApiException e) { throw e; }
        catch (Exception e) { throw badRequest("Could not read Excel statement. Use a readable .xls or .xlsx workbook."); }
    }

    private Sheet findTransactionSheet(Workbook workbook, DataFormatter formatter, FormulaEvaluator evaluator) {
        for (Sheet sheet : workbook) {
            for (Row row : sheet) {
                List<String> headers = new ArrayList<>();
                for (int i = 0; i < row.getLastCellNum(); i++) {
                    Cell cell = row.getCell(i, Row.MissingCellPolicy.RETURN_BLANK_AS_NULL);
                    headers.add(cell == null ? "" : formatter.formatCellValue(cell, evaluator));
                }
                if (isTransactionHeader(headers)) return sheet;
            }
        }
        return null;
    }

    private boolean isTransactionHeader(List<String> headers) {
        List<String> normalized = headers.stream().map(CsvTransactionParser::normalizeHeader).toList();
        boolean date = hasAny(normalized, "date", "txn date", "transaction date", "date of transaction",
                "value date", "posting date", "posted date", "trans date");
        boolean description = hasAny(normalized, "description", "narration", "particulars", "details",
                "transaction details", "transaction name", "merchant name", "merchant", "payee",
                "paid to", "paid from", "received from", "recipient", "beneficiary", "party", "name");
        boolean amount = hasAny(normalized, "amount", "transaction amount", "total amount", "transaction value",
                "amount (inr)", "amount (rs)", "amt", "debit", "debit amount", "credit", "credit amount");
        return date && description && amount;
    }

    private boolean hasAny(List<String> headers, String... aliases) {
        for (String alias : aliases) if (headers.contains(normalizeHeader(alias))) return true;
        return false;
    }

    private MultipartFile pdfAsCsv(MultipartFile file) {
        Pattern fallbackAmountPattern = Pattern.compile("(?:Rs\\.?\\s*|\\p{Sc}|\\?)?\\s*[-+]?\\d[\\d,]*(?:\\.\\d{1,2})?");
        try (var pdf = Loader.loadPDF(file.getBytes())) {
            String text = new PDFTextStripper().getText(pdf);
            List<String> lines = text.lines().map(String::trim).filter(s -> !s.isBlank()).toList();
            StringWriter csv = new StringWriter();
            try (CSVPrinter printer = new CSVPrinter(csv, CSVFormat.DEFAULT)) {
                printer.printRecord("Date", "Description", "Amount", "Transaction Type");
                Pattern amountPattern = Pattern.compile("(?:[₹?]|Rs\\.?\\s*)?\\s*[-+]?\\d[\\d,]*(?:\\.\\d{1,2})?");
                String date = null;
                String description = "";
                boolean transactionIdSeen = false;
                for (String line : lines) {
                    if (tryParseDate(line) != null) {
                        date = line;
                        description = "";
                        transactionIdSeen = false;
                        continue;
                    }
                    if (date == null) continue;
                    if (line.matches("(?i)^\\d{1,2}:\\d{2}(?::\\d{2})?\\s*(?:am|pm)$")) continue;
                    if (line.matches("(?i)^UPI txn ID:.*")) { transactionIdSeen = true; continue; }
                    if (line.matches("(?i)^Note:.*") || line.matches("(?i)^Date\\s+Transaction details.*")) continue;
                    // Navi statements put the bank/account text and transaction amount
                    // on one line, but the account mask is not consistent (and may not
                    // use X characters). The amount is the final numeric value there.
                    if (line.matches("(?i)^.*\\b(?:Bank|Wallet)\\b.*")) {
                        Matcher amountMatcher = amountPattern.matcher(line);
                        String amount = "";
                        while (amountMatcher.find()) amount = amountMatcher.group().replaceAll("(?i)Rs\\.?\\s*", "").replace("₹", "").replace("?", "").replaceAll("[ ,]", "").trim();
                        if (!description.isBlank() && !amount.isBlank()) {
                            String direction = description.matches("(?i)^Received from\\b.*") ? "CREDIT" : "DEBIT";
                            printer.printRecord(date, description, amount, direction);
                        }
                        date = null;
                        description = "";
                        continue;
                    }
                    if (line.matches("(?i)^(?:Paid to|Received from)\\b.*")) {
                        description = line;
                    } else if (!transactionIdSeen && !description.isBlank()) {
                        description += " " + line;
                    }
                }
            }
            if (csv.toString().lines().count() <= 1) {
                String blockRows = pdfRowsFromSeparateLines(lines, fallbackAmountPattern);
                if (blockRows.lines().count() > 1) {
                    csv = new StringWriter().append(blockRows);
                } else {
                StringWriter fallback = new StringWriter();
                try (CSVPrinter printer = new CSVPrinter(fallback, CSVFormat.DEFAULT)) {
                    printer.printRecord("Date", "Description", "Amount", "Transaction Type");
                    Pattern datePattern = Pattern.compile("(?i)(?<!\\d)(\\d{4}[-/.]\\d{1,2}[-/.]\\d{1,2}|\\d{1,2}[-/. ](?:\\d{1,2}|[A-Za-z]{3,9})[-/. , ]\\d{2,4}|[A-Za-z]{3,9}\\s+\\d{1,2},?\\s+\\d{2,4})(?!\\d)");
                    for (String line : lines) {
                        Matcher dm = datePattern.matcher(line);
                        if (!dm.find()) continue;
                        Matcher am = fallbackAmountPattern.matcher(line);
                        String amount = "";
                        int amountStart = -1;
                        while (am.find()) {
                            amount = am.group().replaceAll("(?i)Rs\\.?\\s*", "").replace("₹", "").replace("?", "").replaceAll("[ ,]", "").trim();
                            amountStart = am.start();
                        }
                        if (amount.isBlank()) continue;
                        String description = (line.substring(0, dm.start()) + " " + line.substring(dm.end(), amountStart)).trim();
                        if (!description.isBlank()) printer.printRecord(dm.group(1), description, amount,
                                description.matches("(?i)^Received from\\b.*") ? "CREDIT" : "DEBIT");
                    }
                }
                csv = fallback;
                }
            }
            if (csv.toString().lines().count() <= 1) throw badRequest("No readable transaction rows found in PDF. Scanned/image-only PDFs need OCR; export the statement as CSV or Excel.");
            return asMultipart("statement.csv", csv.toString());
        } catch (ApiException e) { throw e; }
        catch (Exception e) { throw badRequest("Could not read PDF statement. Upload a text-based PDF or export it as CSV/Excel."); }
    }

    /** Handles PDF layouts where PDFBox emits each transaction field on its own line. */
    private String pdfRowsFromSeparateLines(List<String> lines, Pattern amountPattern) throws IOException {
        StringWriter output = new StringWriter();
        try (CSVPrinter printer = new CSVPrinter(output, CSVFormat.DEFAULT)) {
            printer.printRecord("Date", "Description", "Amount", "Transaction Type");
            Pattern currencyOnly = Pattern.compile("(?i)^\\s*(?:[\\p{Sc}?]|Rs\\.?\\s*)\\s*[-+]?\\d[\\d,]*(?:\\.\\d{1,2})?\\s*$");
            LocalDate date = null;
            String description = "";
            for (String line : lines) {
                LocalDate parsedDate = tryParseDate(line);
                if (parsedDate != null) {
                    date = parsedDate;
                    description = "";
                    continue;
                }
                if (date == null || line.matches("(?i)^\\d{1,2}:\\d{2}(?::\\d{2})?\\s*(?:am|pm)$")) continue;
                if (currencyOnly.matcher(line).matches()) {
                    Matcher matcher = amountPattern.matcher(line);
                    String amount = "";
                    while (matcher.find()) amount = matcher.group().replaceAll("(?i)Rs\\.?\\s*", "")
                            .replaceAll("[\\p{Sc}?]", "").replaceAll("[ ,]", "").trim();
                    if (!description.isBlank() && !amount.isBlank()) {
                        String direction = description.matches("(?i)^Received from\\b.*") ? "CREDIT" : "DEBIT";
                        printer.printRecord(date.toString(), description, amount, direction);
                    }
                    date = null;
                    description = "";
                    continue;
                }
                String candidate = line.trim();
                if (candidate.matches("(?i)^UPI\\s*[:\\-]?\\s*.+")
                        && !candidate.matches("(?i)^UPI\\s+(?:txn|transaction|ID)\\b.*")) {
                    candidate = candidate.replaceFirst("(?i)^UPI\\s*[:\\-]?\\s*", "").trim();
                }
                if (candidate.isBlank() || candidate.matches("(?i)^(?:UPI\\s+(?:txn|transaction)|txn(?:\\s+ID)?|transaction\\s+ID|UTR|reference|ref|paid\\s+via|paid\\s+by|sent\\s+using|payment\\s+via|bank|wallet|account|note|date|time|status)\\b.*")
                        || candidate.matches("^[\\p{Pd}\\d\\s:.,]+$")
                        || candidate.matches("(?i)^.*(?:txn|transaction|utr|reference|ref)\\s*(?:id)?\\s*[:#].*")) continue;
                if (description.isBlank()) description = candidate;
            }
        }
        return output.toString();
    }

    private MultipartFile asMultipart(String name, String content) {
        byte[] bytes = content.getBytes(StandardCharsets.UTF_8);
        return new MultipartFile() {
            public String getName() { return "file"; }
            public String getOriginalFilename() { return name; }
            public String getContentType() { return "text/csv"; }
            public boolean isEmpty() { return bytes.length == 0; }
            public long getSize() { return bytes.length; }
            public byte[] getBytes() { return bytes.clone(); }
            public java.io.InputStream getInputStream() { return new java.io.ByteArrayInputStream(bytes); }
            public void transferTo(java.io.File destination) throws IOException { java.nio.file.Files.write(destination.toPath(), bytes); }
        };
    }

    private Columns columns(Map<String, Integer> headers, UploadMapping mapping) {
        int date = resolveOptional(headers, mapping == null ? null : mapping.dateColumn(),
                "date", "txn date", "transaction date", "transaction date time", "date of transaction",
                "value date", "posting date", "posted date", "trans date");
        if (date < 0) {
            throw badRequest("CSV is missing a date column. Add a date column such as Date, "
                    + "Transaction Date, Posting Date or Value Date, then upload the file again.");
        }
        int description = resolve(headers, mapping == null ? null : mapping.descriptionColumn(),
                "description", "narration", "particulars", "details", "transaction details",
                "transaction name", "merchant name", "merchant", "payee", "paid to", "paid from", "received from", "recipient",
                "beneficiary", "party", "party name", "counterparty", "name",
                "transaction remarks", "remarks");
        int amount = resolveOptional(headers, mapping == null ? null : mapping.amountColumn(),
                "amount", "transaction amount", "total amount", "transaction value",
                "amount (inr)", "amount (₹)", "amount (rs)", "amt");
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
                "date", "txn date", "transaction date", "transaction date time", "date of transaction",
                "value date", "posting date", "posted date", "trans date");
        boolean hasDescription = hasHeader(headers, mapping == null ? null : mapping.descriptionColumn(),
                "description", "narration", "particulars", "details", "transaction details",
                "transaction name", "merchant name", "merchant", "payee", "paid to", "paid from", "received from", "recipient",
                "beneficiary", "party", "party name", "counterparty", "name",
                "transaction remarks", "remarks");
        boolean hasAmount = hasHeader(headers, mapping == null ? null : mapping.amountColumn(),
                        "amount", "transaction amount", "total amount", "transaction value",
                        "amount (inr)", "amount (₹)", "amount (rs)", "amt")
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
            if (rawAmount.startsWith("+")) return "income";
            if (rawAmount.startsWith("-") || (rawAmount.startsWith("(") && rawAmount.endsWith(")"))) return "expense";
        }
        String description = value(record, columns.description());
        return description.matches("(?is).*(?:salary|payroll|income|refund|cashback|dividend|interest|stipend|pension|deposit|received|credited|credit[-_\\s]+in).*")
                ? "income" : "expense";
    }

    private BigDecimal decimalAmount(String raw) {
        String normalized = raw.replace("₹", "").replaceAll("(?i)\\bINR\\b|Rs\\.?\\s*", "")
                .replace(",", "").replaceAll("\\s", "").replace("(", "-").replace(")", "");
        return new BigDecimal(normalized).abs().setScale(2, java.math.RoundingMode.HALF_UP);
    }

    private String value(CSVRecord record, int index) {
        return index < 0 || index >= record.size() ? "" : record.get(index).trim();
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
