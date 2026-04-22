import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('Executing RLS setup...');

  // 1. Create role and grant privileges
  await prisma.$executeRawUnsafe(`
    DO $$
    BEGIN
        IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'eoffice_user') THEN
            CREATE ROLE eoffice_user WITH LOGIN PASSWORD '123456';
        END IF;
    END $$;
  `);
  
  await prisma.$executeRawUnsafe(`GRANT USAGE ON SCHEMA public TO eoffice_user;`);
  await prisma.$executeRawUnsafe(`GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO eoffice_user;`);
  await prisma.$executeRawUnsafe(`GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO eoffice_user;`);
  await prisma.$executeRawUnsafe(`ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO eoffice_user;`);
  await prisma.$executeRawUnsafe(`ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO eoffice_user;`);

  // 2. Setup RLS Policies for tables with REQUIRED branch_id
  await prisma.$executeRawUnsafe(`
    DO $$
    DECLARE
        t text;
    BEGIN
        FOR t IN 
            SELECT unnest(ARRAY[
                'users', 'departments', 'password_history', 'documents', 'doc_attachments', 
                'doc_approvals', 'doc_signatures', 'doc_publish', 'doc_history', 'doc_revisions', 
                'notifications', 'user_certificates', 'sign_delegations', 'ai_search_index'
            ])
        LOOP
            EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
            EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
            
            EXECUTE format('DROP POLICY IF EXISTS branch_isolation_policy ON %I', t);

            EXECUTE format('
                CREATE POLICY branch_isolation_policy ON %I
                FOR ALL
                TO eoffice_user
                USING (
                    current_setting(''app.current_branch_id'', true) = ''''
                    OR branch_id = NULLIF(current_setting(''app.current_branch_id'', true), '''')::integer 
                )
                WITH CHECK (
                    current_setting(''app.current_branch_id'', true) = ''''
                    OR branch_id = NULLIF(current_setting(''app.current_branch_id'', true), '''')::integer 
                );
            ', t);
        END LOOP;
    END $$;
  `);

  // 3. Setup RLS Policies for tables with OPTIONAL branch_id
  await prisma.$executeRawUnsafe(`
    DO $$
    DECLARE
        t text;
    BEGIN
        FOR t IN 
            SELECT unnest(ARRAY[
                'roles', 'positions', 'document_types', 'workflows', 'system_logs'
            ])
        LOOP
            EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
            EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
            
            EXECUTE format('DROP POLICY IF EXISTS branch_isolation_policy ON %I', t);

            EXECUTE format('
                CREATE POLICY branch_isolation_policy ON %I
                FOR ALL
                TO eoffice_user
                USING (
                    branch_id IS NULL
                    OR current_setting(''app.current_branch_id'', true) = ''''
                    OR branch_id = NULLIF(current_setting(''app.current_branch_id'', true), '''')::integer 
                )
                WITH CHECK (
                    branch_id IS NULL
                    OR current_setting(''app.current_branch_id'', true) = ''''
                    OR branch_id = NULLIF(current_setting(''app.current_branch_id'', true), '''')::integer 
                );
            ', t);
        END LOOP;
    END $$;
  `);

  console.log('✅ RLS Setup executed successfully!');
}

main()
  .catch((e) => {
    console.error('Failed to execute RLS setup:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
