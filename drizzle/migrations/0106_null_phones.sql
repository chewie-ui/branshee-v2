UPDATE "customers" SET "phone" = NULL WHERE lower(trim("phone")) IN ('null', 'undefined');
