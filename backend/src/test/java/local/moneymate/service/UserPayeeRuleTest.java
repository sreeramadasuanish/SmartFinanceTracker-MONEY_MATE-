package local.moneymate.service;

import local.moneymate.entity.Category;
import local.moneymate.entity.User;
import local.moneymate.entity.UserPayeeRule;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.*;

class UserPayeeRuleTest {
    @Test
    void firstConfirmationCreatesRuleAtOne() {
        Category food = category(1L);
        UserPayeeRule rule = new UserPayeeRule(mock(User.class), "metro mart", food);
        assertEquals(1, rule.getTimesConfirmed());
    }

    @Test
    void sameCategoryReachesAutomaticThresholdOnSecondConfirmation() {
        Category food = category(1L);
        UserPayeeRule rule = new UserPayeeRule(mock(User.class), "metro mart", food);
        rule.confirm(food);
        assertEquals(2, rule.getTimesConfirmed());
    }

    @Test
    void changingCategoryOverridesRuleAndResetsConfirmationCount() {
        Category food = category(1L);
        Category shopping = category(2L);
        UserPayeeRule rule = new UserPayeeRule(mock(User.class), "metro mart", food);
        rule.confirm(food);
        rule.confirm(shopping);
        assertEquals(1, rule.getTimesConfirmed());
        assertEquals(shopping, rule.getCategory());
    }

    private Category category(long id) {
        Category category = mock(Category.class);
        when(category.getId()).thenReturn(id);
        return category;
    }
}
