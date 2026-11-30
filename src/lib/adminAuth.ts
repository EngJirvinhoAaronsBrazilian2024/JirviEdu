import { compare, hash } from 'bcrypt-ts';
import { db, doc, getDoc, setDoc } from './db';

const DEFAULT_ADMIN_HASH = '$2b$10$dH1kydb21BVMDG/khog4velymZr.CYZ5eI8g8Byr79iMfdL5.dFAS';
const ADMIN_DOC_ID = 'admin_main';

export interface AdminProfile {
  id: string;
  fullName: string;
  email: string;
  updatedAt?: number;
}

export async function verifyAdminPassword(password: string): Promise<boolean> {
  if (!password) return false;
  try {
    const passSnap = await getDoc(doc(db, 'teacher_passwords', ADMIN_DOC_ID));
    if (passSnap.exists()) {
      const data = passSnap.data() as any;
      if (data?.passwordHash && typeof data.passwordHash === 'string') {
        return await compare(password, data.passwordHash);
      }
    }
  } catch {
    // Fall back to default hash if DB is not yet configured or unreachable
  }
  return await compare(password, DEFAULT_ADMIN_HASH);
}

export async function updateAdminPassword(newPassword: string): Promise<void> {
  const passwordHash = await hash(newPassword, 10);
  await setDoc(doc(db, 'teacher_passwords', ADMIN_DOC_ID), { passwordHash });
}

export async function getAdminProfile(): Promise<AdminProfile> {
  try {
    const snap = await getDoc(doc(db, 'admins', ADMIN_DOC_ID));
    if (snap.exists()) {
      const data = snap.data() as any;
      const email = data?.email || '';
      // Email column stores either plain email or encoded "FullName | email"
      if (email.includes('||')) {
        const [fullName, addr] = email.split('||');
        return {
          id: ADMIN_DOC_ID,
          fullName: fullName.trim() || 'Administrator',
          email: addr.trim(),
        };
      }
      return {
        id: ADMIN_DOC_ID,
        fullName: 'Administrator',
        email,
      };
    }
  } catch {
    // Ignore read failure and return defaults
  }
  return {
    id: ADMIN_DOC_ID,
    fullName: 'Administrator',
    email: '',
  };
}

export async function saveAdminProfile(fullName: string, email: string): Promise<void> {
  const encoded = `${fullName.trim() || 'Administrator'}||${email.trim()}`;
  await setDoc(doc(db, 'admins', ADMIN_DOC_ID), {
    email: encoded,
    createdAt: Date.now(),
  });
}

export function generateSecureTempPassword(length = 10): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*';
  const all = upper + lower + digits + symbols;

  const pick = (charset: string, byte: number) => charset[byte % charset.length];
  const bytes = new Uint8Array(Math.max(length, 8));
  crypto.getRandomValues(bytes);

  const chars = [
    pick(upper, bytes[0]),
    pick(lower, bytes[1]),
    pick(digits, bytes[2]),
    pick(symbols, bytes[3]),
  ];
  for (let i = 4; i < length; i++) {
    chars.push(pick(all, bytes[i]));
  }
  // Fisher-Yates shuffle using random bytes
  const shuffleBytes = new Uint8Array(chars.length);
  crypto.getRandomValues(shuffleBytes);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = shuffleBytes[i] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}
