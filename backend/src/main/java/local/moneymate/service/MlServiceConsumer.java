package local.moneymate.service;

import local.moneymate.exception.ApiException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;
import org.springframework.boot.web.client.RestTemplateBuilder;
import java.math.BigDecimal;
import java.time.Duration;
import java.util.Map;

@Service
public class MlServiceConsumer {

    private final RestTemplate restTemplate;
    private final String mlServiceUrl;

    public MlServiceConsumer(RestTemplateBuilder builder,
                             @Value("${moneymate.ml-service-url}") String mlServiceUrl) {
        this.restTemplate = builder
                .setConnectTimeout(Duration.ofSeconds(3))
                .setReadTimeout(Duration.ofSeconds(5))
                .build();
        this.mlServiceUrl = mlServiceUrl.replaceAll("/+$", "") + "/friendly-advice";
    }

    public Map<String, Object> fetchFriendlyAdvice(
            BigDecimal monthlyIncome,
            BigDecimal savingsGoal,
            BigDecimal totalBudget,
            BigDecimal currentSpent,
            Map<String, BigDecimal> categorySpendings,
            Map<String, BigDecimal> categoryBudgets
    ) {
        Map<String, Object> requestPayload = Map.of(
                "monthly_income", monthlyIncome,
                "savings_goal", savingsGoal,
                "total_budget", totalBudget,
                "current_spent", currentSpent,
                "category_spendings", categorySpendings,
                "category_budgets", categoryBudgets
        );

        try {
            Map<?, ?> response = restTemplate.postForObject(mlServiceUrl, requestPayload, Map.class);
            if (response == null || !(response.get("adviceList") instanceof java.util.List<?>)) {
                throw new ApiException(HttpStatus.BAD_GATEWAY, "Advisor service returned an invalid response.");
            }
            return Map.of(
                    "adviceList", response.get("adviceList"),
                    "generatedBy", "rules-based advisor");
        } catch (RestClientException error) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE,
                    "Personalized recommendations are temporarily unavailable. Please try again later.");
        }
    }
}