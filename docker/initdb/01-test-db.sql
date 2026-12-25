-- Separate database for automated tests, so tests never touch your real data.
CREATE DATABASE lifeos_test OWNER lifeos;
CREATE DATABASE lifeos_e2e OWNER lifeos;
