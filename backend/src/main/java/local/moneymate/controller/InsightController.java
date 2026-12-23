
package local.moneymate.controller;

import local.moneymate.dto.BudgetResponse;
import local.moneymate.dto.GoalResponse;
import local.moneymate.dto.InsightResponse;
import local.moneymate.security.AppUserDetails;
import local.moneymate.service.BudgetService;
import local.moneymate.service.GoalService;
import local.moneymate.service.MlServiceConsumer;
import local.moneymate.service.TransactionService;
import org.springframework.web.bind.annotation.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/advisor")
public class InsightController {

    private final MlServiceConsumer mlServiceConsumer;
    private final TransactionService transactionService;
    private final BudgetService budgetService;
    private final GoalService goalService;

    public InsightController(
            MlServiceConsumer mlServiceConsumer,
            TransactionService transactionService,
            BudgetService budgetService,
            GoalService goalService) {
        this.mlServiceConsumer = mlServiceConsumer;
        this.transactionService = transactionService;
        this.budgetService = budgetService;
        this.goalService = goalService;
    }

    @GetMapping("/suggestions")
    public Map<String, Object> getAdvisorSuggestions(
            @AuthenticationPrincipal AppUserDetails user,
            @RequestParam(required = false) String month) {

        InsightResponse insightData = transactionService.insights(user.getId(), month);

        BigDecimal currentSpent = insightData.totalSpend() == null
                ? BigDecimal.ZERO
                : insightData.totalSpend();

        Map<String, BigDecimal> categorySpendings = new HashMap<>();

        if (insightData.categoryTotals() != null) {
            for (InsightResponse.CategoryTotal category
                    : insightData.categoryTotals()) {
                categorySpendings.put(category.category(), category.amount());
            }
        }

        List<BudgetResponse> budgets = budgetService.list(user.getId());
        List<GoalResponse> goals = goalService.list(user.getId());

        BigDecimal totalBudget = budgets.stream()
                .filter(budget -> "monthly".equalsIgnoreCase(budget.period()))
                .map(BudgetResponse::limit)
                .filter(value -> value != null)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        Map<String, BigDecimal> categoryBudgets = budgets.stream()
                .filter(budget -> "monthly".equalsIgnoreCase(budget.period()))
                .filter(budget -> budget.limit() != null)
                .collect(java.util.stream.Collectors.toMap(
                        BudgetResponse::categoryName,
                        BudgetResponse::limit,
                        BigDecimal::max));

        YearMonth currentMonth = YearMonth.from(LocalDate.now());
        BigDecimal savingsGoal = goals.stream()
                .filter(goal -> goal.targetDate() != null && goal.targetDate().isAfter(LocalDate.now()))
                .map(goal -> {
                    long monthsRemaining = Math.max(1, ChronoUnit.MONTHS.between(
                            currentMonth, YearMonth.from(goal.targetDate())));
                    BigDecimal remaining = goal.targetAmount().subtract(
                            goal.savedAmount() == null ? BigDecimal.ZERO : goal.savedAmount())
                            .max(BigDecimal.ZERO);
                    return remaining.divide(BigDecimal.valueOf(monthsRemaining), 2,
                            java.math.RoundingMode.CEILING);
                })
                .filter(value -> value.compareTo(BigDecimal.ZERO) > 0)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        return mlServiceConsumer.fetchFriendlyAdvice(
                insightData.totalIncome() == null ? BigDecimal.ZERO : insightData.totalIncome(),
                savingsGoal,
                totalBudget,
                currentSpent,
                categorySpendings,
                categoryBudgets
        );
    }
}
