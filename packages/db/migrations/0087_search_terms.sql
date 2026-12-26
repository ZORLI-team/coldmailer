CREATE VIRTUAL TABLE `companies_terms` USING fts5vocab('companies_search', 'row');--> statement-breakpoint
CREATE VIRTUAL TABLE `contacts_terms` USING fts5vocab('contacts_search', 'row');
