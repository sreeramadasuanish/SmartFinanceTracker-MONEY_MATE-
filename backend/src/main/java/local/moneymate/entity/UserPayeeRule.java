package local.moneymate.entity;

import jakarta.persistence.*;
import java.time.LocalDateTime;

@Entity
@Table(name = "user_payee_rules", uniqueConstraints =
        @UniqueConstraint(name = "uk_user_payee_rules_user_payee", columnNames = {"user_id", "payee_key"}))
public class UserPayeeRule {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;
    @Column(name = "payee_key", nullable = false, length = 500)
    private String payeeKey;
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "category_id", nullable = false)
    private Category category;
    @Column(name = "times_confirmed", nullable = false)
    private int timesConfirmed;
    @Column(name = "last_updated", nullable = false)
    private LocalDateTime lastUpdated;

    protected UserPayeeRule() {}
    public UserPayeeRule(User user, String payeeKey, Category category) {
        this.user = user;
        this.payeeKey = payeeKey;
        this.category = category;
        this.timesConfirmed = 1;
        this.lastUpdated = LocalDateTime.now();
    }
    public Long getId() { return id; }
    public User getUser() { return user; }
    public String getPayeeKey() { return payeeKey; }
    public Category getCategory() { return category; }
    public int getTimesConfirmed() { return timesConfirmed; }
    public LocalDateTime getLastUpdated() { return lastUpdated; }
    public void confirm(Category nextCategory) {
        if (category.getId().equals(nextCategory.getId())) timesConfirmed++;
        else { category = nextCategory; timesConfirmed = 1; }
        lastUpdated = LocalDateTime.now();
    }
}
