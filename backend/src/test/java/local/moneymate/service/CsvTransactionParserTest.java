package local.moneymate.service;

import local.moneymate.dto.UploadMapping;
import local.moneymate.exception.ApiException;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.charset.StandardCharsets;

import static org.junit.jupiter.api.Assertions.*;

class CsvTransactionParserTest {
    private final CsvTransactionParser parser = new CsvTransactionParser();

    @Test
    void detectsIndianDateAndQuotedRupeeAmountWithThousandsSeparator() {
        var file = csv("Date,Narration,Withdrawal Amt,Deposit Amt,Reference\n"
                + "14/08/2025,UPI-SWIGGY,\"₹1,234.50\",,ref-1\n");

        var row = parser.parse(file, null).get(0);

        assertEquals("UPI-SWIGGY", row.description());
        assertEquals("2025-08-14", row.date().toString());
        assertEquals(new BigDecimal("1234.50"), row.amount());
    }

    @Test
    void usesCreditWhenDebitIsEmptyAndHonorsManualColumnMapping() {
        var file = csv("posted,merchant,out,in\n01-09-2025,Salary,,\"2,500.00\"\n");
        var mapping = new UploadMapping("posted", "merchant", null, "out", "in");

        var row = parser.parse(file, mapping).get(0);

        assertEquals(new BigDecimal("2500.00"), row.amount());
        assertEquals("2025-09-01", row.date().toString());
    }

    @Test
    void detectsTransactionFieldsWhenColumnsAreInAnArbitraryOrder() {
        var file = csv("Reference,Deposit Amt,Narration,Unused,Date,Withdrawal Amt\n"
                + "ref-1,,UPI-SWIGGY,ignore,14/08/2025,\"₹1,234.50\"\n"
                + "ref-2,\"₹75,000.00\",SALARY-CREDIT-ACME,ignore,15/08/2025,\n");

        var rows = parser.parse(file, null);

        assertEquals(2, rows.size());
        assertEquals("UPI-SWIGGY", rows.get(0).description());
        assertEquals("2025-08-14", rows.get(0).date().toString());
        assertEquals(new BigDecimal("1234.50"), rows.get(0).amount());
        assertEquals("SALARY-CREDIT-ACME", rows.get(1).description());
        assertEquals(new BigDecimal("75000.00"), rows.get(1).amount());
        assertEquals("income", rows.get(1).direction());
        assertEquals("expense", rows.get(0).direction());
    }

    @Test
    void recognizesCreditWhenDebitColumnContainsZeroAndUsesSignedAmountForExpense() {
        var file = csv("Date,Description,Amount,Debit,Credit\n"
                + "2025-09-01,Monthly transfer,0,0,2500\n"
                + "2025-09-02,Merchant payment,-125.50,,\n");

        var rows = parser.parse(file, null);

        assertEquals("income", rows.get(0).direction());
        assertEquals(new BigDecimal("2500.00"), rows.get(0).amount());
        assertEquals("expense", rows.get(1).direction());
        assertEquals(new BigDecimal("125.50"), rows.get(1).amount());
    }

    @Test
    void findsNaviTransactionTableAfterPreambleAndSkipsRepeatedHeadersAndDetails() {
        var file = csv(",,ACCOUNT HOLDER,\n"
                + ",Statement period,,, \n"
                + "Date,Transaction details,Account,Amount\n"
                + "12 Oct 2026,UPI-COFFEE,ICICI Bank,\"₹1,019\"\n"
                + "7:04 PM,UPI txn ID: redacted,,\n"
                + ",Note: Paid via UPI,,\n"
                + "Date,Transaction details,Account,Amount\n"
                + "30 Sep 2026,UPI-RECHARGE,ICICI Bank,₹299\n");

        var rows = parser.parse(file, null);

        assertEquals(2, rows.size());
        assertEquals("2026-10-12", rows.get(0).date().toString());
        assertEquals("UPI-COFFEE", rows.get(0).description());
        assertEquals(new BigDecimal("1019.00"), rows.get(0).amount());
        assertEquals("2026-09-30", rows.get(1).date().toString());
    }

    @Test
    void parsesPhonePeStatementWithMonthNamesAndCreditDebitTransactionTypes() {
        var file = csv("Transaction Statement for 9100112944\n"
                + "Duration,\"22 Jul, 2026 - 20 Oct, 2026\"\n"
                + "Date,Time,Transaction Details,Transaction ID,UTR,Transaction Type,Credit/debit instrument,Amount\n"
                + "\"Oct 12, 2026\",\"05:44 am\",\"Invested in Axis Liquid Fund\",MFP123,628550376594,DEBIT,\"Paid by XXXXXXXXXX68\",100\n"
                + "\"Oct 11, 2026\",\"10:35 pm\",\"Received from Rithvik Iiit Pune\",T123,388678827070,CREDIT,\"Credited to XXXXXXXXXX68\",80\n"
                + "\"Sept 27, 2026\",\"02:59 pm\",\"Received from Mourya Iiitp\",T124,499674570331,CREDIT,\"Credited to XXXXXXXXXX68\",100\n");

        var rows = parser.parse(file, null);

        assertEquals(3, rows.size());
        assertEquals("2026-10-12", rows.get(0).date().toString());
        assertEquals("Invested in Axis Liquid Fund", rows.get(0).description());
        assertEquals("expense", rows.get(0).direction());
        assertEquals("2026-10-11", rows.get(1).date().toString());
        assertEquals("income", rows.get(1).direction());
        assertEquals("2026-09-27", rows.get(2).date().toString());
        assertEquals("income", rows.get(2).direction());
    }

    @Test
    void acceptsCommonDateFormatsAndMerchantNameHeaders() {
        var file = csv("Transaction Date,Merchant Name,Transaction Amount\n"
                + "2026-10-12,Cafe,100\n"
                + "12/10/2026,Metro,200\n"
                + "12-Oct-2026,Pharmacy,300\n"
                + "12 October 2026,Store,400\n"
                + "10/12/2026 5:44 am,Hotel,500\n");

        var rows = parser.parse(file, null);

        assertEquals(5, rows.size());
        assertEquals("2026-10-12", rows.get(0).date().toString());
        assertEquals("2026-10-12", rows.get(1).date().toString());
        assertEquals("2026-10-12", rows.get(2).date().toString());
        assertEquals("2026-10-12", rows.get(3).date().toString());
        assertEquals("2026-10-12", rows.get(4).date().toString());
    }

    @Test
    void reportsAllRowsWithMissingOrInvalidBasicFieldsForCorrection() {
        var file = csv("Date,Description,Amount\n"
                + "2026-10-12,,100\n"
                + "not-a-date,Cafe,50\n"
                + "2026-10-14,Shop,\n");

        var error = assertThrows(ApiException.class, () -> parser.parse(file, null));

        assertTrue(error.getMessage().contains("Row 2 is missing a description/payee"));
        assertTrue(error.getMessage().contains("Row 3 has invalid date 'not-a-date'"));
        assertTrue(error.getMessage().contains("Row 4 is missing an amount"));
        assertTrue(error.getMessage().contains("Correct those rows in the CSV"));
    }

    @Test
    void reportsClearlyWhenTheCsvDoesNotContainADateColumn() {
        var file = csv("Reference,Narration,Withdrawal Amt\nref-1,UPI-SWIGGY,500.00\n");

        var error = assertThrows(ApiException.class, () -> parser.parse(file, null));

        assertTrue(error.getMessage().contains("CSV is missing a date column"));
        assertTrue(error.getMessage().contains("Transaction Date"));
    }

    @Test
    void rejectsRowsWithoutRequiredColumnsOrData() {
        var file = csv("date,description,amount\n");
        assertThrows(ApiException.class, () -> parser.parse(file, null));
    }

    @Test
    void parsesTheIncludedSampleBankCsv() throws Exception {
        byte[] sample = Files.readAllBytes(Path.of("..", "frontend", "sample-bank.csv"));
        var file = new MockMultipartFile("file", "sample-bank.csv", "text/csv", sample);

        var rows = parser.parse(file, null);

        assertEquals(10, rows.size());
        assertEquals(new BigDecimal("1234.50"), rows.get(0).amount());
        assertEquals(new BigDecimal("75000.00"), rows.get(8).amount());
    }

    private MockMultipartFile csv(String contents) {
        return new MockMultipartFile("file", "bank.csv", "text/csv",
                contents.getBytes(StandardCharsets.UTF_8));
    }
}
