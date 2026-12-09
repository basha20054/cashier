-- Add SUPER_ADMIN role for the platform owner (only account allowed to create/manage subscribers).
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'SUPER_ADMIN';
