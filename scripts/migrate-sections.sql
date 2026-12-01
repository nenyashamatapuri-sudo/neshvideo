-- Two more sections: Corporate, and Events & PR.
--
-- The first version of the table only allowed two categories. If that rule is
-- still on the table, saving a piece into a new section fails, so drop it and
-- put back one that knows all six. Safe to run more than once.

alter table portfolio_pieces drop constraint if exists portfolio_pieces_category_check;

alter table portfolio_pieces add constraint portfolio_pieces_category_check
  check (category in ('directing', 'photography', 'videography', 'corporate', 'events', 'production'));
