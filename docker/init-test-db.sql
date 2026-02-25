-- Creates the test database alongside the main one.
-- This runs automatically when the Postgres container first starts.
CREATE DATABASE restlearn_test;
GRANT ALL PRIVILEGES ON DATABASE restlearn_test TO restlearn;
