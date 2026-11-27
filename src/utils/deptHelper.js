// Shared department helpers (APJ PN may come from any PN* department, e.g. PN1 / PN2)

/** True for PN, PN1, PN2, ... (case-insensitive) */
export const isPNDept = (dept) => /^PN\d*$/i.test(String(dept || '').trim());

/** Approver-line row (Appr_DeptID) -> 'PN' token for any PN* dept, otherwise uppercased dept */
export const normalizeApprDept = (dept) => {
  const d = String(dept || '').trim().toUpperCase();
  return isPNDept(d) ? 'PN' : d;
};

/** Account is an APJ account: NIK starts with 'APJ' or Jabatan 'APJ' */
export const isAPJAccount = (user) => {
  if (!user) return false;
  const nik = String(user.emp_NIK || user.log_NIK || user.NIK || '').trim().toUpperCase();
  const jabatan = String(user.Jabatan || '').trim().toUpperCase();
  return nik.startsWith('APJ') || jabatan === 'APJ';
};

/**
 * Employee-based (emp_DeptID of logged-in user) APJ PN access:
 * PN1 employees (unchanged) + APJ accounts in any PN* dept (e.g. APJ7 in PN2).
 * Regular PN2 employees are NOT included.
 */
export const hasPNAPJAccess = (user) => {
  if (!user) return false;
  const dept = String(user.emp_DeptID || '').trim().toUpperCase();
  return dept === 'PN1' || (isAPJAccount(user) && isPNDept(dept));
};

/**
 * Approver-line entry (external API row) is an APJ PN entry.
 * PN1 rows keep legacy behaviour; other PN* depts (e.g. PN2) only count for APJ rows,
 * so regular NIKs (e.g. RSA Manager PN2 in Berita Acara Appr_No 3) are not treated as APJ PN.
 */
export const isPNApjEntry = (entry) => {
  if (!entry) return false;
  const d = String(entry.Appr_DeptID || '').trim().toUpperCase();
  if (!isPNDept(d)) return false;
  if (d === 'PN1') return true;
  return /^APJ/i.test(String(entry.Appr_ID || '').trim()) || String(entry.Appr_CC || '').trim().toUpperCase() === 'APJ';
};

/**
 * Strict APJ PN signer/approver row: PN* dept AND (Appr_ID starts with 'APJ' OR Appr_CC === 'APJ').
 * Applies to PN1 and PN2 alike (regular NIKs such as 464 / RSA are NOT APJ PN).
 */
export const isAPJPNSignerRow = (row) => {
  if (!row) return false;
  if (!isPNDept(row.Appr_DeptID)) return false;
  return /^APJ/i.test(String(row.Appr_ID || '').trim()) || String(row.Appr_CC || '').trim().toUpperCase() === 'APJ';
};
