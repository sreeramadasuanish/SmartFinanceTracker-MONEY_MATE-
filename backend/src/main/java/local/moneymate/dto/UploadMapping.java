package local.moneymate.dto;
public record UploadMapping(String dateColumn, String descriptionColumn, String amountColumn,
                            String debitColumn, String creditColumn, String directionColumn) {
    public UploadMapping(String dateColumn, String descriptionColumn, String amountColumn,
                         String debitColumn, String creditColumn) {
        this(dateColumn, descriptionColumn, amountColumn, debitColumn, creditColumn, null);
    }
}
