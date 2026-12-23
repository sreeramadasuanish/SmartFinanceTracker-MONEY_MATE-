USE moneymate;

INSERT INTO categories (name, color)
VALUES
  ('Food & Dining', '#E69F00'),
  ('Transport', '#56B4E9'),
  ('Shopping', '#CC79A7'),
  ('Bills', '#0072B2'),
  ('Entertainment', '#F0E442'),
  ('Transfer', '#009E73'),
  ('Health', '#D55E00'),
  ('Other', '#666666')
ON DUPLICATE KEY UPDATE color = VALUES(color);
