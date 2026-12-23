package local.moneymate.service;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.assertEquals;

class PayeeNormalizerTest {
    @Test
    void stripsPaymentPrefixAndNormalizesMetroMart() {
        assertEquals("metro mart", PayeeNormalizer.normalizePayee("Paid to METRO MART"));
        assertEquals(PayeeNormalizer.normalizePayee("Paid to METRO MART"),
                PayeeNormalizer.normalizePayee("Metro Mart"));
    }

    @Test
    void stripsStatementBoilerplateAndIds() {
        assertEquals("metro mart", PayeeNormalizer.normalizePayee(
                "Paid via Navi UPI Paid to METRO MART UPI txn ID: 123456"));
        assertEquals("arun kumar", PayeeNormalizer.normalizePayee("Received from Arun Kumar 998877"));
        assertEquals("metro mart", PayeeNormalizer.normalizePayee("Sent using Paytm UPI Metro Mart"));
    }
}
