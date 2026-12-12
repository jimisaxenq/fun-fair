
import { createClient } from '@supabase/supabase-js';
import { stdin, stdout } from 'node:process';
import { randomUUID } from 'node:crypto';

const supabaseUrl = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceKey) {
  console.error('Missing Supabase environment variables.');
  process.exit(1);
}

if (!stdin.isTTY || typeof stdin.setRawMode !== 'function') {
  console.error('Run this script in the VS Code terminal.');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
});

function askHidden(question) {
  return new Promise((resolve, reject) => {
    let value = '';

    stdout.write(question);
    stdin.setRawMode(true);
    stdin.resume();

    function cleanup() {
      stdin.removeListener('data', onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write('\n');
    }

    function onData(buffer) {
      for (const char of buffer.toString()) {
        if (char === '\u0003') {
          cleanup();
          reject(new Error('Cancelled.'));
          return;
        }

        if (char === '\r' || char === '\n') {
          cleanup();
          resolve(value);
          return;
        }

        if (char === '\u007f' || char === '\b') {
          value = value.slice(0, -1);
        } else {
          value += char;
        }
      }
    }

    stdin.on('data', onData);
  });
}

async function createAdmin(username, password) {
  const internalEmail =
    `${username.toLowerCase()}@fc-login.invalid`;

  const temporaryUsername =
    `FC_SETUP_${randomUUID().replaceAll('-', '').slice(0, 16)}`;

  console.log(`Creating ${username}...`);

  const { data, error } = await supabase.auth.admin.createUser({
    email: internalEmail,
    password,
    email_confirm: true,
    user_metadata: {
      username: temporaryUsername,
    },
  });

  if (error) {
    throw new Error(`${username}: ${error.message}`);
  }

  if (!data.user) {
    throw new Error(`${username}: No user returned by Supabase.`);
  }

  const userId = data.user.id;

  try {
    // Set the trusted app metadata.
    const { error: metadataError } =
      await supabase.auth.admin.updateUserById(userId, {
        user_metadata: { username },
        app_metadata: { fc_admin_provisioned: 'true' },
      });

    if (metadataError) {
      throw metadataError;
    }

    // Promote the profile using the service-role client.
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .update({
        username,
        role: 'admin',
        player_number: null,
      })
      .eq('id', userId)
      .select('username, role, player_number')
      .single();

    if (profileError) {
      throw profileError;
    }

    if (
      profile.username !== username ||
      profile.role !== 'admin' ||
      profile.player_number !== null
    ) {
      throw new Error('Administrator profile verification failed.');
    }

    console.log(`${username}: created and verified successfully.`);
  } catch (error) {
    // Avoid leaving a partially provisioned account behind.
    const { error: deleteError } =
      await supabase.auth.admin.deleteUser(userId);

    if (deleteError) {
      console.error(
        `WARNING: Could not clean up partial account ${username}:`,
        deleteError.message
      );
    }

    throw new Error(`${username}: ${error.message}`);
  }
}

async function main() {
  console.log('FC administrator account setup\n');

  const password1 = await askHidden(
    'Enter a strong password for FCAdmin1: '
  );
  const confirm1 = await askHidden(
    'Confirm the password for FCAdmin1: '
  );

  if (password1 !== confirm1) {
    throw new Error('FCAdmin1 passwords do not match.');
  }

  if (password1.length < 12) {
    throw new Error('FCAdmin1 password must be at least 12 characters.');
  }

  const password2 = await askHidden(
    'Enter a strong password for FCAdmin2: '
  );
  const confirm2 = await askHidden(
    'Confirm the password for FCAdmin2: '
  );

  if (password2 !== confirm2) {
    throw new Error('FCAdmin2 passwords do not match.');
  }

  if (password2.length < 12) {
    throw new Error('FCAdmin2 password must be at least 12 characters.');
  }

  if (password1 === password2) {
    throw new Error('Please choose different passwords for each admin.');
  }

  await createAdmin('FCAdmin1', password1);
  await createAdmin('FCAdmin2', password2);

  console.log('\nBoth administrator accounts are ready.');
}

main().catch((error) => {
  console.error('\nProvisioning stopped:', error.message);
  process.exitCode = 1;
});
