package local.moneymate.service;

import local.moneymate.dto.UploadMapping;
import local.moneymate.entity.*;
import local.moneymate.repository.*;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class PayeeMemoryServiceTest {
    @Test
    void correctionCreatesPerUserRule() {
        TransactionRepository txns = mock(TransactionRepository.class);
        UserRepository users = mock(UserRepository.class);
        CategoryRepository categories = mock(CategoryRepository.class);
        UserPayeeRuleRepository rules = mock(UserPayeeRuleRepository.class);
        User user = mock(User.class);
        Category food = category(1L, "Food & Dining");
        Transaction transaction = new Transaction(user, "Paid to METRO MART", "metro mart",
                new BigDecimal("30.00"), LocalDate.now(), food, BigDecimal.ZERO,
                TransactionStatus.UNVERIFIED, "hash");
        when(user.getId()).thenReturn(7L);
        when(txns.findById(99L)).thenReturn(Optional.of(transaction));
        when(categories.findById(1L)).thenReturn(Optional.of(food));
        when(rules.findByUser_IdAndPayeeKey(7L, "metro mart")).thenReturn(Optional.empty());
        when(users.findById(7L)).thenReturn(Optional.of(user));
        var service = service(txns, users, categories, mock(CsvTransactionParser.class),
                mock(MlPredictionClient.class), rules);

        service.correct(99L, 1L, 7L);

        verify(rules).save(argThat(rule -> rule.getUser().equals(user)
                && rule.getPayeeKey().equals("metro mart") && rule.getTimesConfirmed() == 1));
    }

    @Test
    void twoConfirmationsApplyRememberedCategoryWithoutCallingMl() {
        TransactionRepository txns = mock(TransactionRepository.class);
        UserRepository users = mock(UserRepository.class);
        CategoryRepository categories = mock(CategoryRepository.class);
        UserPayeeRuleRepository rules = mock(UserPayeeRuleRepository.class);
        MlPredictionClient ml = mock(MlPredictionClient.class);
        User user = mock(User.class);
        when(user.getId()).thenReturn(7L);
        when(users.findById(7L)).thenReturn(Optional.of(user));
        var row = new CsvTransactionParser.ParsedTransaction(LocalDate.parse("2026-10-01"),
                "Paid to METRO MART", new BigDecimal("45.00"));
        CsvTransactionParser parser = parserFor(row);
        when(txns.findAllByDedupeHashIn(anyCollection())).thenReturn(List.of());
        Category shopping = category(2L, "Shopping");
        UserPayeeRule rule = new UserPayeeRule(user, "metro mart", shopping);
        rule.confirm(shopping);
        when(rules.findAllByUser_IdAndPayeeKeyIn(eq(7L), anyCollection())).thenReturn(List.of(rule));
        when(txns.saveAll(anyList())).thenAnswer(call -> call.getArgument(0));
        var service = service(txns, users, categories, parser, ml, rules);

        var response = service.upload(new MockMultipartFile("file", "x.csv", "text/csv", new byte[]{1}),
                7L, new UploadMapping(null, null, null, null, null));

        assertEquals("remembered", response.transactions().get(0).categorizationSource());
        assertEquals("auto", response.transactions().get(0).status());
        assertEquals("Shopping", response.transactions().get(0).categoryName());
        verifyNoInteractions(ml);
    }

    @Test
    void payeeRulesAreLookedUpForTheCurrentUserOnly() {
        TransactionRepository txns = mock(TransactionRepository.class);
        UserRepository users = mock(UserRepository.class);
        CategoryRepository categories = mock(CategoryRepository.class);
        UserPayeeRuleRepository rules = mock(UserPayeeRuleRepository.class);
        MlPredictionClient ml = mock(MlPredictionClient.class);
        User user = mock(User.class);
        when(user.getId()).thenReturn(22L);
        when(users.findById(22L)).thenReturn(Optional.of(user));
        var row = new CsvTransactionParser.ParsedTransaction(LocalDate.parse("2026-10-01"),
                "Paid to METRO MART", new BigDecimal("45.00"));
        CsvTransactionParser parser = parserFor(row);
        when(parser.parse(any(), any())).thenReturn(List.of(row));
        when(txns.findAllByDedupeHashIn(anyCollection())).thenReturn(List.of());
        Category shopping = category(2L, "Shopping");
        User otherUser = mock(User.class);
        when(otherUser.getId()).thenReturn(7L);
        UserPayeeRule otherUsersRule = new UserPayeeRule(otherUser, "metro mart", shopping);
        when(rules.findAllByUser_IdAndPayeeKeyIn(anyLong(), anyCollection())).thenAnswer(call ->
                call.<Long>getArgument(0) == 7L ? List.of(otherUsersRule) : List.of());
        when(categories.findByNameIgnoreCase("Shopping")).thenReturn(Optional.of(shopping));
        when(ml.predict(anyList())).thenReturn(List.of(new MlPredictionClient.Prediction(
                "Shopping", new BigDecimal("0.95"), "auto", "metro mart")));
        when(txns.saveAll(anyList())).thenAnswer(call -> call.getArgument(0));
        var service = service(txns, users, categories, parser, ml, rules);

        var response = service.upload(new MockMultipartFile("file", "x.csv", "text/csv", new byte[]{1}),
                22L, new UploadMapping(null, null, null, null, null));

        verify(rules).findAllByUser_IdAndPayeeKeyIn(eq(22L), argThat(keys -> keys.contains("metro mart")));
        assertEquals("model", response.transactions().get(0).categorizationSource());
        verify(ml).predict(anyList());
    }

    private CsvTransactionParser parserFor(CsvTransactionParser.ParsedTransaction row) {
        CsvTransactionParser parser = mock(CsvTransactionParser.class);
        when(parser.parse(any(), any())).thenReturn(List.of(row));
        return parser;
    }

    private Category category(long id, String name) {
        Category category = mock(Category.class);
        when(category.getId()).thenReturn(id);
        when(category.getName()).thenReturn(name);
        when(category.getColor()).thenReturn("#007C78");
        return category;
    }

    private TransactionService service(TransactionRepository transactions, UserRepository users,
                                       CategoryRepository categories, CsvTransactionParser parser,
                                       MlPredictionClient ml, UserPayeeRuleRepository rules) {
        return new TransactionService(transactions, users, categories, parser, ml, rules);
    }
}
