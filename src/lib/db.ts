import { supabase } from "./supabase";
export const db = {};
export const storage = {};
export function collection(dbInstance: any, path: string) {
  return { type: 'collection', path };
}
export function doc(dbInstance: any, path: string, id?: string) {
  return { type: 'doc', path: id ? `${path}/${id}` : path };
}
export function query(collectionRef: any, ...constraints: any[]) {
  return { ...collectionRef, constraints };
}
export function where(field: string, op: string, val: any) {
  return { type: 'where', field, op, val };
}
function camelToSnake(obj: any) {
  if (typeof obj !== 'object' || obj === null) return obj;
  if (Array.isArray(obj)) return obj.map(camelToSnake);
  const newObj: any = {};
  for (const [key, value] of Object.entries(obj)) {
    const snakeKey = key.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`);
    if (typeof value === 'number' && (key.endsWith('At') || key.endsWith('Time') || key === 'deadline')) {
      newObj[snakeKey] = new Date(value).toISOString();
    } else {
      newObj[snakeKey] = camelToSnake(value);
    }
  }
  return newObj;
}
function snakeToCamel(obj: any) {
  if (typeof obj !== 'object' || obj === null) return obj;
  if (Array.isArray(obj)) return obj.map(snakeToCamel);
  const newObj: any = {};
  for (const [key, value] of Object.entries(obj)) {
    const camelKey = key.replace(/_([a-z])/g, (g) => g[1].toUpperCase());
    if (typeof value === 'string' && value.match(/^\d{4}-\d{2}-\d{2}T/) && (camelKey.endsWith('At') || camelKey.endsWith('Time') || camelKey === 'deadline')) {
      newObj[camelKey] = new Date(value).getTime();
    } else {
      newObj[camelKey] = snakeToCamel(value);
    }
  }
  return newObj;
}
function parsePath(path: string) {
  const parts = path.split('/');
  const conditions: any = {};
  
  if (parts.length >= 5 && parts[4] === 'submissions') {
    conditions['module_id'] = parts[1];
    conditions['assignment_id'] = parts[3];
    return { table: 'submissions', docId: parts[5], conditions };
  }
  
  if (parts.length >= 3) {
    if (parts[2] === 'enrollments' || parts[2] === 'lectures' || parts[2] === 'assignments' || parts[2] === 'materials' || parts[2] === 'learningMaterials') {
      conditions['module_id'] = parts[1];
      const tableRaw = parts[2].replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
      return { table: tableRaw, docId: parts[3], conditions };
    }
  }
  
  return { table: parts[0].replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`), docId: parts[1], conditions };
}
export async function getDoc(docRef: any) {
  const { table, docId, conditions } = parsePath(docRef.path);
  let idField = 'id';
  if (table === 'enrollments' || table === 'submissions') {
    idField = 'student_id';
  }
  let q: any = supabase.from(table).select('*').eq(idField, docId);
  for (const [k, v] of Object.entries(conditions)) {
    if (table === 'submissions' && k === 'module_id') continue;
    q = q.eq(k, v);
  }
  const { data, error } = await q.maybeSingle();
  if (error || !data) {
    return { exists: () => false, data: () => null, id: docId };
  }
  const resultData = snakeToCamel(data);
  return { exists: () => true, data: () => resultData, id: docId };
}
export async function getDocs(queryRef: any) {
  const { table, conditions } = parsePath(queryRef.path);
  
  let q: any = supabase.from(table).select('*');
  for (const [k, v] of Object.entries(conditions)) {
    if (table === 'submissions' && k === 'module_id') continue;
    q = q.eq(k, v);
  }
  if (queryRef.constraints) {
    for (const c of queryRef.constraints) {
      if (c.type === 'where') {
        const field = c.field.replace(/[A-Z]/g, (letter: string) => `_${letter.toLowerCase()}`);
        if (c.op === '==') {
          q = q.eq(field, c.val);
        } else if (c.op === 'in') {
          q = q.in(field, c.val);
        }
      }
    }
  }
  const { data, error } = await q;
  if (error) throw error;
  const docs = (data || []).map((d: any) => {
    const resultData = snakeToCamel(d);
    return {
      id: d.id || d.student_id,
      data: () => resultData
    };
  });
  return {
    empty: docs.length === 0,
    docs,
    forEach: (cb: any) => docs.forEach(cb)
  };
}
class LocalEmitter {
  listeners: Set<Function> = new Set();
  emit() {
    this.listeners.forEach(fn => fn());
  }
  subscribe(fn: Function) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}
export const mutationEmitter = new LocalEmitter();
export async function setDoc(docRef: any, data: any, _options: { merge?: boolean } = {}) {
  const { table, docId, conditions } = parsePath(docRef.path);
  const d = { ...data };
  if (table === 'students' || table === 'teachers') {
    if ('password' in d) {
      if (d.password) {
        const passTable = table === 'students' ? 'student_passwords' : 'teacher_passwords';
        try {
          await supabase.from(passTable).upsert({ id: docId, password_hash: d.password }, { onConflict: 'id' });
        } catch (e) {
          console.warn('password update failed', e);
        }
      }
      delete d.password;
    }
  }
  const payload = camelToSnake({ ...d, ...conditions });
  if (table === 'submissions') delete payload.module_id;

  let onConflict = 'id';
  if (table === 'enrollments') {
    payload.student_id = docId;
    onConflict = 'student_id,module_id';
  } else if (table === 'submissions') {
    payload.student_id = docId;
    onConflict = 'assignment_id,student_id';
    let queryObj: any = supabase.from('submissions').select('id').eq('student_id', docId);
    for (const [k, v] of Object.entries(conditions)) {
      if (k === 'module_id') continue;
      queryObj = queryObj.eq(k, v);
    }
    const { data: existingData } = await queryObj.maybeSingle();
    if (existingData && existingData.id) {
      payload.id = existingData.id;
    }
  } else {
    payload.id = docId;
  }

  const { error } = await supabase.from(table).upsert(payload, { onConflict });
  if (error) throw error;
  mutationEmitter.emit();
}
export async function updateDoc(docRef: any, data: any) {
  const { table, docId, conditions } = parsePath(docRef.path);
  const d = { ...data };
  if (table === 'students' || table === 'teachers') {
    if ('password' in d) {
      if (d.password) {
        const passTable = table === 'students' ? 'student_passwords' : 'teacher_passwords';
        try {
          await supabase.from(passTable).upsert({ id: docId, password_hash: d.password }, { onConflict: 'id' });
        } catch (e) {
          console.warn('password update failed', e);
        }
      }
      delete d.password;
    }
  }
  const snakeData = camelToSnake(d);
  if (Object.keys(snakeData).length > 0) {
    let q: any = supabase.from(table).update(snakeData);
    if (table === 'enrollments' || table === 'submissions') {
      q = q.eq('student_id', docId);
    } else {
      q = q.eq('id', docId);
    }
    for (const [k, v] of Object.entries(conditions)) {
      if (table === 'submissions' && k === 'module_id') continue;
      q = q.eq(k, v);
    }
    const { error } = await q;
    if (error) throw error;
  }
  mutationEmitter.emit();
}
export async function deleteDoc(docRef: any) {
  const { table, docId, conditions } = parsePath(docRef.path);
  let q: any = supabase.from(table).delete();
  if (table === 'enrollments' || table === 'submissions') {
    q = q.eq('student_id', docId);
  } else {
    q = q.eq('id', docId);
  }
  for (const [k, v] of Object.entries(conditions)) {
    if (table === 'submissions' && k === 'module_id') continue;
    q = q.eq(k, v);
  }
  const { error } = await q;
  if (error) throw error;
  mutationEmitter.emit();
}
export async function addDoc(collectionRef: any, data: any) {
  const { table } = parsePath(collectionRef.path);
  const id = Date.now().toString(36) + Math.random().toString(36).substring(2, 8);
  const payload = camelToSnake({ id, ...data });
  
  const { error } = await supabase.from(table).insert([payload]);
  if (error) throw error;
  mutationEmitter.emit();
  return { id };
}
export function onSnapshot(ref: any, callback: Function, errorCb?: Function) {
  let isMounted = true;
  let lastData = '';
  let isFetching = false;
  let timeoutId: any;

  const fetchData = async () => {
    if (isFetching || !isMounted) return;
    isFetching = true;
    try {
      let snap;
      if (ref.type === 'doc') {
        snap = await getDoc(ref);
      } else {
        snap = await getDocs(ref);
      }
      if (!isMounted) return;
      const extractedData = ref.type === 'doc' ? snap.data() : snap.docs.map((d: any) => d.data());
      const newData = JSON.stringify(extractedData);
      if (newData !== lastData) {
        lastData = newData;
        callback(snap);
      }
    } catch (err: any) {
      if (err?.message?.includes('timed out')) {
        // ignore polling timeouts silently
      } else if (isMounted && errorCb) {
        errorCb(err);
      }
    } finally {
      isFetching = false;
      if (isMounted) {
        timeoutId = setTimeout(fetchData, 30000);
      }
    }
  };

  fetchData();
  const unsubMutation = mutationEmitter.subscribe(() => {
    if (!isFetching) {
      clearTimeout(timeoutId);
      fetchData();
    }
  });

  return () => {
    isMounted = false;
    clearTimeout(timeoutId);
    unsubMutation();
  };
}
// Storage helpers
export function ref(_storageInstance: any, path: string) {
  return { path };
}
export async function uploadBytes(storageRef: any, file: File) {
  const { error } = await supabase.storage.from('files').upload(storageRef.path, file, {
    upsert: true
  });
  if (error) throw error;
  return { ref: storageRef };
}
export async function getDownloadURL(storageRef: any) {
  const { data } = supabase.storage.from('files').getPublicUrl(storageRef.path);
  return data.publicUrl;
}
import { compare } from 'bcrypt-ts';
export async function authenticateTeacher(regNumber: string, passwordStr: string) {
  const normalizedReg = regNumber.trim();
  const { data, error } = await supabase
    .from('teachers')
    .select('*')
    .ilike('reg_number', normalizedReg)
    .maybeSingle();
  if (error) {
    console.error("Error fetching teacher:", error);
    throw new Error(error.message || 'Database error while verifying teacher.');
  }
  if (!data) return null;
  const resultData = snakeToCamel(data);
  
  const { data: passData, error: passError } = await supabase
    .from('teacher_passwords')
    .select('*')
    .eq('id', data.id)
    .maybeSingle();
  if (passError) {
    console.error("Error fetching teacher password:", passError);
    throw new Error(passError.message || 'Database error while verifying teacher credentials.');
  }
  if (!passData) {
    if (passwordStr === 'password123' || passwordStr === normalizedReg || passwordStr === data.reg_number || passwordStr === 'password') {
      return { id: data.id, data: () => resultData };
    }
    return null;
  }
  
  const hashStr = passData.password_hash;
  if (!hashStr) {
    if (passwordStr === 'password123' || passwordStr === normalizedReg || passwordStr === data.reg_number || passwordStr === 'password') {
      return { id: data.id, data: () => resultData };
    }
    return null;
  }
  let isValid = false;
  if (hashStr.startsWith('$2')) {
    isValid = await compare(passwordStr, hashStr);
  } else {
    isValid = hashStr === passwordStr;
  }
  if (!isValid) return null;
  return { id: data.id, data: () => resultData };
}

export async function authenticateStudent(regNumber: string, passwordStr: string) {
  const normalizedReg = regNumber.trim();
  const { data, error } = await supabase
    .from('students')
    .select('*')
    .ilike('reg_number', normalizedReg)
    .maybeSingle();
  if (error) {
    console.error("Error fetching student:", error);
    throw new Error(error.message || 'Database error while verifying student.');
  }
  if (!data) return null;
  const resultData = snakeToCamel(data);
  
  const { data: passData, error: passError } = await supabase
    .from('student_passwords')
    .select('*')
    .eq('id', data.id)
    .maybeSingle();
  if (passError) {
    console.error("Error fetching student password:", passError);
    throw new Error(passError.message || 'Database error while verifying student credentials.');
  }
  if (!passData) {
    if (passwordStr === 'password123' || passwordStr === normalizedReg || passwordStr === data.reg_number || passwordStr === 'password') {
      return { id: data.id, data: () => resultData };
    }
    return null;
  }
  
  const hashStr = passData.password_hash;
  if (!hashStr) {
    if (passwordStr === 'password123' || passwordStr === normalizedReg || passwordStr === data.reg_number || passwordStr === 'password') {
      return { id: data.id, data: () => resultData };
    }
    return null;
  }
  let isValid = false;
  if (hashStr.startsWith('$2')) {
    isValid = await compare(passwordStr, hashStr);
  } else {
    isValid = hashStr === passwordStr;
  }
  if (!isValid) return null;
  return { id: data.id, data: () => resultData };
}


