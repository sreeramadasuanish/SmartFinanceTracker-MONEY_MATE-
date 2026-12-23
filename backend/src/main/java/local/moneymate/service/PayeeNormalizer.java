package local.moneymate.service;

import java.util.Locale;
import java.util.regex.Pattern;

/** Normalizes statement narrations to the stable payee key used for user memory. */
public final class PayeeNormalizer {
    private static final Pattern[] BOILERPLATE = {
            Pattern.compile("\\bpaid\\s+via\\s+navi\\s+upi\\b", Pattern.CASE_INSENSITIVE),
            Pattern.compile("\\bupi\\s+txn\\s+id\\b\\s*[:#-]?\\s*[a-z0-9-]*", Pattern.CASE_INSENSITIVE),
            Pattern.compile("\\bsent\\s+using\\b.*?\\bupi\\b", Pattern.CASE_INSENSITIVE)
    };
    private static final Pattern PREFIX = Pattern.compile(
            "^\\s*(?:paid\\s+to|money\\s+sent\\s+to|received\\s+from)\\b", Pattern.CASE_INSENSITIVE);

    private PayeeNormalizer() {}

    public static String normalizePayee(String description) {
        if (description == null) return "";
        String text = description.toLowerCase(Locale.ROOT);
        for (Pattern pattern : BOILERPLATE) text = pattern.matcher(text).replaceAll(" ");
        text = PREFIX.matcher(text).replaceFirst(" ");
        text = text.replaceAll("[^a-z\\s]", " ");
        return text.replaceAll("\\s+", " ").trim();
    }
}
