-- Portfolio CMS schema, v3.
--
-- Adds a "featured" flag so a piece can be given a bigger tile on its
-- section page instead of the automatic rhythm every other piece cycles
-- through. Safe to run more than once.

alter table portfolio_pieces add column if not exists featured boolean not null default false;
