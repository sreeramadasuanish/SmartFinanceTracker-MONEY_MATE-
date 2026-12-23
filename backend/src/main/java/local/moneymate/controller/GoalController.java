package local.moneymate.controller;

import jakarta.validation.Valid;
import local.moneymate.dto.GoalRequest;
import local.moneymate.dto.GoalResponse;
import local.moneymate.security.AppUserDetails;
import local.moneymate.service.GoalService;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import java.util.List;

@RestController
@RequestMapping("/api/goals")
public class GoalController {
    private final GoalService service;
    public GoalController(GoalService service) { this.service = service; }
    @GetMapping
    public List<GoalResponse> list(@AuthenticationPrincipal AppUserDetails user) { return service.list(user.getId()); }
    @PostMapping
    public GoalResponse create(@Valid @RequestBody GoalRequest request,
                               @AuthenticationPrincipal AppUserDetails user) {
        return service.create(request, user.getId());
    }
    @PutMapping("/{id}")
    public GoalResponse update(@PathVariable Long id, @Valid @RequestBody GoalRequest request,
                               @AuthenticationPrincipal AppUserDetails user) {
        return service.update(id, request, user.getId());
    }
    @DeleteMapping("/{id}")
    public void delete(@PathVariable Long id, @AuthenticationPrincipal AppUserDetails user) {
        service.delete(id, user.getId());
    }
}
