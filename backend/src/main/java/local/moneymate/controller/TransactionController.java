package local.moneymate.controller;

import jakarta.validation.Valid;
import local.moneymate.dto.*;
import local.moneymate.security.AppUserDetails;
import local.moneymate.service.TransactionService;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;

@RestController
@RequestMapping("/api")
public class TransactionController {
    private final TransactionService service;
    public TransactionController(TransactionService service) { this.service = service; }

    @PostMapping(value = "/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public UploadResponse upload(@RequestPart("file") MultipartFile file,
                                 @AuthenticationPrincipal AppUserDetails user,
                                 @RequestParam(required = false) String dateColumn,
                                 @RequestParam(required = false) String descriptionColumn,
                                 @RequestParam(required = false) String amountColumn,
                                 @RequestParam(required = false) String debitColumn,
                                 @RequestParam(required = false) String creditColumn,
                                 @RequestParam(required = false) String directionColumn,
                                 @RequestParam(defaultValue = "false") boolean allowDuplicates) {
        UploadMapping mapping = new UploadMapping(dateColumn, descriptionColumn, amountColumn, debitColumn,
                creditColumn, directionColumn);
        return service.upload(file, user.getId(), mapping, allowDuplicates);
    }

    @GetMapping("/transactions")
    public List<TransactionResponse> transactions(@AuthenticationPrincipal AppUserDetails user) {
        return service.list(user.getId());
    }

    @GetMapping("/review-queue")
    public List<TransactionResponse> reviewQueue(@AuthenticationPrincipal AppUserDetails user) {
        return service.reviewQueue(user.getId());
    }

    @PostMapping("/review-queue/clear")
    public ReviewClearResponse clearReviewQueue(@AuthenticationPrincipal AppUserDetails user) {
        return service.clearReviewQueue(user.getId());
    }

    @PutMapping("/transactions/{id}")
    public TransactionResponse correct(@PathVariable Long id, @Valid @RequestBody CorrectionRequest request,
                                       @AuthenticationPrincipal AppUserDetails user) {
        return service.correct(id, request.categoryId(), user.getId());
    }

    @DeleteMapping("/transactions/{id}")
    public void delete(@PathVariable Long id, @AuthenticationPrincipal AppUserDetails user) {
        service.delete(id, user.getId());
    }

    @GetMapping("/insights")
    public InsightResponse insights(@AuthenticationPrincipal AppUserDetails user,
                                    @RequestParam(required = false) String month) {
        return service.insights(user.getId(), month);
    }
}
