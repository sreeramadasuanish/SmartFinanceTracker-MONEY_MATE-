package local.moneymate.controller;

import jakarta.validation.Valid;
import local.moneymate.dto.BudgetRequest;
import local.moneymate.dto.BudgetResponse;
import local.moneymate.security.AppUserDetails;
import local.moneymate.service.BudgetService;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import java.util.List;

@RestController
@RequestMapping("/api/budgets")
public class BudgetController {
    private final BudgetService service;
    public BudgetController(BudgetService service) { this.service = service; }
    @GetMapping
    public List<BudgetResponse> list(@AuthenticationPrincipal AppUserDetails user) {
        return service.list(user.getId());
    }
    @PostMapping
    public BudgetResponse create(@Valid @RequestBody BudgetRequest request,
                                 @AuthenticationPrincipal AppUserDetails user) {
        return service.save(request, user.getId(), null);
    }
    @PutMapping("/{categoryId}")
    public BudgetResponse update(@PathVariable Long categoryId, @Valid @RequestBody BudgetRequest request,
                                 @AuthenticationPrincipal AppUserDetails user) {
        return service.save(request, user.getId(), categoryId);
    }
    @DeleteMapping("/{categoryId}")
    public void delete(@PathVariable Long categoryId, @AuthenticationPrincipal AppUserDetails user) {
        service.delete(categoryId, user.getId());
    }
}
