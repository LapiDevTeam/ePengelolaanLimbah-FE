/**
 * Centralized Access Rights Configuration
 * Single source of truth for determining user permissions across the application.
 * 
 * This file handles:
 * 1. Daftar Ajuan (Permohonan) approval authority
 * 2. Berita Acara signing authority
 * 3. Role-based feature access
 * 4. Department-based access (KL/HSE team)
 * 
 * When modifying permissions, only update this file to ensure consistency
 * across all pages and components.
 */

import { hasPNAPJAccess } from '../utils/deptHelper';

// =============================================================================
// ROLE DEFINITIONS
// =============================================================================

/**
 * Roles that have approval authority for Daftar Ajuan (Permohonan)
 * These users can see Pending Approvals and Approved tabs
 */
export const DAFTAR_AJUAN_APPROVAL_ROLES = ["Manager", "HSE", "APJ"];

/**
 * Roles that have signing/approval authority for Berita Acara
 * Includes PL (Plant/Head of Plant) in addition to standard approval roles
 */
export const BERITA_ACARA_APPROVAL_ROLES = ["Manager", "HSE", "APJ", "QA", "PL"];

/**
 * Special user IDs with elevated permissions
 */
export const SPECIAL_USER_IDS = {
  PJKPO: "PJKPO", // Has approval authority regardless of role
};

/**
 * HSE Manager Jabatan for special access
 */
export const HSE_MANAGER_JABATAN = "Health,Safety & Environment Manager";

/**
 * Department ID for KL (HSE/Lingkungan team)
 */
export const KL_DEPARTMENT_ID = "KL";

/**
 * Department ID for QA (Quality Assurance)
 */
export const QA_DEPARTMENT_ID = "QA";

/**
 * Department ID for PN1 (Production/Plant 1)
 */
export const PN1_DEPARTMENT_ID = "PN1";

// =============================================================================
// BERITA ACARA CREATOR SETTINGS
// =============================================================================

/**
 * Job levels allowed to create Berita Acara (BAP)
 * Combined with department-to-group mapping to determine access
 */
export const BAP_CREATOR_ALLOWED_JOB_LEVELS = ["ofc", "spv", "mgr"];

/**
 * Mapping of department to the golongan groups they can create BAP for.
 * - KL: handled via external approval API (all groups) — not listed here
 * - QA: can only create BAP for 'recall'
 * - PN1: can only create BAP for 'recall-precursor'
 * 
 * To add a new dept, add an entry: "DEPT_ID": ["group1", "group2"]
 */
export const BAP_CREATOR_DEPT_GROUP_MAP = {
  QA: ["recall"],
  PN1: ["recall-precursor"],
};

// =============================================================================
// HELPER FUNCTIONS
// =============================================================================

/**
 * Normalize user object for consistent access
 * @param {object} user - User object from AuthContext
 * @returns {object} Normalized user object with safe defaults
 */
const normalizeUser = (user) => {
  if (!user) return null;
  return {
    role: user.role || null,
    log_NIK: user.log_NIK || null,
    Jabatan: user.Jabatan || null,
    // APJ accounts in any PN* dept (e.g. APJ7 in PN2) are treated like PN1 for APJ PN access.
    // Regular PN2 employees keep their own dept (not widened).
    emp_DeptID: hasPNAPJAccess(user) ? PN1_DEPARTMENT_ID : (user.emp_DeptID ? String(user.emp_DeptID).toUpperCase() : null),
    emp_JobLevelID: user.emp_JobLevelID ? String(user.emp_JobLevelID).toLowerCase() : null,
    Job_LevelID: user.Job_LevelID != null ? Number(user.Job_LevelID) : null,
  };
};

// =============================================================================
// DAFTAR AJUAN (PERMOHONAN) PERMISSIONS
// =============================================================================

/**
 * Check if user has approval authority for Daftar Ajuan
 * Used in: Dashboard.jsx, DaftarAjuan.jsx, DataTable.jsx
 * 
 * @param {object} user - User object from AuthContext
 * @returns {boolean} True if user can approve Daftar Ajuan
 */
export const hasDaftarAjuanApprovalAuthority = (user) => {
  const normalizedUser = normalizeUser(user);
  if (!normalizedUser) return false;

  // Check if user is PJKPO (special access)
  if (normalizedUser.log_NIK === SPECIAL_USER_IDS.PJKPO) {
    return true;
  }

  // Check if user has an approval role
  if (normalizedUser.role && DAFTAR_AJUAN_APPROVAL_ROLES.includes(normalizedUser.role)) {
    return true;
  }

  return false;
};

// =============================================================================
// BERITA ACARA PERMISSIONS
// =============================================================================

/**
 * Check if user has approval/signing authority for Berita Acara
 * Used in: Dashboard.jsx, BeritaAcaraDataTable.jsx, DetailBeritaAcara.jsx
 * 
 * @param {object} user - User object from AuthContext
 * @returns {boolean} True if user can approve/sign Berita Acara
 */
export const hasBeritaAcaraApprovalAuthority = (user) => {
  const normalizedUser = normalizeUser(user);
  if (!normalizedUser) return false;

  // Check if user has an approval role for Berita Acara
  if (normalizedUser.role && BERITA_ACARA_APPROVAL_ROLES.includes(normalizedUser.role)) {
    return true;
  }

  return false;
};

/**
 * Check if user can create Berita Acara (BAP) based on department + job level + golongan group.
 * This is a synchronous/local check. The KL officer check via external approval API
 * is handled separately in the component.
 * 
 * Rules:
 * - User's emp_DeptID must be in BAP_CREATOR_DEPT_GROUP_MAP
 * - User's emp_JobLevelID must be in BAP_CREATOR_ALLOWED_JOB_LEVELS
 * - If group is provided, the group must be in the dept's allowed groups
 * - If group is not provided, returns true if dept+level match (any group)
 * 
 * Used in: BeritaAcara.jsx, FormBeritaAcara.jsx
 * 
 * @param {object} user - User object from AuthContext
 * @param {string} [group] - The current golongan group (e.g. 'limbah-b3', 'recall', 'recall-precursor')
 * @returns {boolean} True if user can create BAP by dept+level for the given group
 */
export const canCreateBeritaAcaraByDeptLevel = (user, group) => {
  const normalizedUser = normalizeUser(user);
  if (!normalizedUser) return false;

  // Check job level first
  const levelAllowed = normalizedUser.emp_JobLevelID && BAP_CREATOR_ALLOWED_JOB_LEVELS.includes(normalizedUser.emp_JobLevelID);
  if (!levelAllowed) return false;

  // Check department is in the mapping
  const allowedGroups = normalizedUser.emp_DeptID && BAP_CREATOR_DEPT_GROUP_MAP[normalizedUser.emp_DeptID];
  if (!allowedGroups) return false;

  // If group is specified, check if dept is allowed for that specific group
  if (group) {
    return allowedGroups.includes(group);
  }

  // No group specified — dept+level match is enough
  return true;
};

// =============================================================================
// DEPARTMENT-BASED PERMISSIONS
// =============================================================================

/**
 * Check if user is from KL department (HSE/Lingkungan team)
 * KL users can view all permohonan data
 * Used in: Dashboard.jsx, DaftarAjuan.jsx
 * 
 * @param {object} user - User object from AuthContext
 * @returns {boolean} True if user is from KL department
 */
export const isFromKLDepartment = (user) => {
  const normalizedUser = normalizeUser(user);
  if (!normalizedUser) return false;

  return normalizedUser.emp_DeptID === KL_DEPARTMENT_ID;
};

/**
 * Check if user is HSE Manager (based on Jabatan)
 * HSE Manager has access to rejected items view
 * Used in: DaftarAjuan.jsx
 * 
 * @param {object} user - User object from AuthContext
 * @returns {boolean} True if user is HSE Manager
 */
export const isHSEManager = (user) => {
  const normalizedUser = normalizeUser(user);
  if (!normalizedUser) return false;

  return normalizedUser.Jabatan === HSE_MANAGER_JABATAN;
};

/**
 * Check if user is from QA department (Quality Assurance)
 * Used for department-specific filtering and access
 * 
 * @param {object} user - User object from AuthContext
 * @returns {boolean} True if user is from QA department
 */
export const isFromQADepartment = (user) => {
  const normalizedUser = normalizeUser(user);
  if (!normalizedUser) return false;

  return normalizedUser.emp_DeptID === QA_DEPARTMENT_ID;
};

/**
 * Check if user is from PN1 department (Production/Plant 1)
 * Used for department-specific filtering and access
 * 
 * @param {object} user - User object from AuthContext
 * @returns {boolean} True if user is from PN1 department
 */
export const isFromPN1Department = (user) => {
  const normalizedUser = normalizeUser(user);
  if (!normalizedUser) return false;

  return normalizedUser.emp_DeptID === PN1_DEPARTMENT_ID;
};

// =============================================================================
// ROLE-BASED PERMISSIONS
// =============================================================================

/**
 * Check if user is a Pemohon (applicant)
 * Used in: DataTable.jsx, BeritaAcaraDataTable.jsx, FormBeritaAcara.jsx
 * 
 * @param {object} user - User object from AuthContext
 * @returns {boolean} True if user role is Pemohon
 */
export const isPemohon = (user) => {
  const normalizedUser = normalizeUser(user);
  if (!normalizedUser) return false;
  return normalizedUser.role === "Pemohon";
};

/**
 * Check if user is a Manager
 * Used in: DataTable.jsx, BeritaAcaraDataTable.jsx, DetailAjuan.jsx
 * 
 * @param {object} user - User object from AuthContext
 * @returns {boolean} True if user role is Manager
 */
export const isManager = (user) => {
  const normalizedUser = normalizeUser(user);
  if (!normalizedUser) return false;
  return normalizedUser.role === "Manager";
};

/**
 * Check if user is HSE role
 * Used in: DataTable.jsx, DetailAjuan.jsx
 * 
 * @param {object} user - User object from AuthContext
 * @returns {boolean} True if user role is HSE
 */
export const isHSE = (user) => {
  const normalizedUser = normalizeUser(user);
  if (!normalizedUser) return false;
  return normalizedUser.role === "HSE";
};

/**
 * Check if user is APJ role
 * 
 * @param {object} user - User object from AuthContext
 * @returns {boolean} True if user role is APJ
 */
export const isAPJ = (user) => {
  const normalizedUser = normalizeUser(user);
  if (!normalizedUser) return false;
  return normalizedUser.role === "APJ";
};

/**
 * Check if user is QA role
 * 
 * @param {object} user - User object from AuthContext
 * @returns {boolean} True if user role is QA
 */
export const isQA = (user) => {
  const normalizedUser = normalizeUser(user);
  if (!normalizedUser) return false;
  return normalizedUser.role === "QA";
};

/**
 * Check if user is PL (Plant/Head of Plant) role
 * 
 * @param {object} user - User object from AuthContext
 * @returns {boolean} True if user role is PL
 */
export const isPL = (user) => {
  const normalizedUser = normalizeUser(user);
  if (!normalizedUser) return false;
  return normalizedUser.role === "PL";
};

/**
 * Check if user is PJKPO (special user)
 * 
 * @param {object} user - User object from AuthContext
 * @returns {boolean} True if user is PJKPO
 */
export const isPJKPO = (user) => {
  const normalizedUser = normalizeUser(user);
  if (!normalizedUser) return false;
  return normalizedUser.log_NIK === SPECIAL_USER_IDS.PJKPO;
};

// =============================================================================
// COMBINED/COMPLEX PERMISSIONS
// =============================================================================

/**
 * Check if user can see action buttons in DetailAjuan (Approve/Reject)
 * Used in: DetailAjuan.jsx
 * 
 * @param {object} user - User object from AuthContext
 * @param {object} data - Application data with status, isProdukPangan, currentStepLevel, processedByCurrentUser
 * @param {boolean} fromApprovedTab - Whether viewing from Approved tab
 * @returns {boolean} True if user can see action buttons
 */
export const canShowApprovalActions = (user, data, fromApprovedTab = false) => {
  if (!user || !data) return false;

  // Already viewed from approved tab - no actions
  if (fromApprovedTab) return false;

  // Not in progress - no actions
  if (data.status !== 'InProgress') return false;

  // Already processed by current user - no actions
  if (data.processedByCurrentUser) return false;

  // Manager or HSE can always approve if conditions met
  if (isManager(user) || isHSE(user)) {
    return true;
  }

  // PJKPO can approve produk pangan at APJ step (level 2)
  if (isPJKPO(user) && data.isProdukPangan === true && data.currentStepLevel === 2) {
    return true;
  }

  return false;
};

/**
 * Job Level threshold for restricted (operator/pelaksana) access.
 * Job_LevelID >= this value can only create drafts, view, and edit.
 * They CANNOT submit or delete ajuan.
 */
export const RESTRICTED_JOB_LEVEL = 7;

/**
 * Check if user can create new ajuan
 * Currently any logged-in user can create
 * Used in: FormAjuanPemusnahan.jsx
 * 
 * @param {object} user - User object from AuthContext
 * @returns {boolean} True if user can create ajuan
 */
export const canCreateAjuan = (user) => {
  return !!user;
};

/**
 * Check if user can submit ajuan (send draft into approval workflow)
 * Job_LevelID >= 7 (operator/pelaksana) CANNOT submit.
 * Job_LevelID 1–6 (supervisor and above) CAN submit.
 * This is about data operations only, NOT approval workflow.
 * Used in: DataTable.jsx
 * 
 * @param {object} user - User object from AuthContext
 * @returns {boolean} True if user can submit ajuan
 */
export const canSubmitAjuan = (user) => {
  const normalizedUser = normalizeUser(user);
  if (!normalizedUser) return false;

  const jobLevel = normalizedUser.Job_LevelID;
  // If job level info is not available, allow (backward compatibility)
  if (jobLevel === null || jobLevel === undefined) return true;

  return jobLevel < RESTRICTED_JOB_LEVEL;
};

/**
 * Check if user can delete ajuan
 * Job_LevelID >= 7 (operator/pelaksana) CANNOT delete.
 * Job_LevelID 1–6 (supervisor and above) CAN delete.
 * This is about data operations only, NOT approval workflow.
 * Used in: DataTable.jsx
 * 
 * @param {object} user - User object from AuthContext
 * @returns {boolean} True if user can delete ajuan
 */
export const canDeleteAjuan = (user) => {
  const normalizedUser = normalizeUser(user);
  if (!normalizedUser) return false;

  const jobLevel = normalizedUser.Job_LevelID;
  // If job level info is not available, allow (backward compatibility)
  if (jobLevel === null || jobLevel === undefined) return true;

  return jobLevel < RESTRICTED_JOB_LEVEL;
};

/**
 * Check if user can see the tabs navigation in DaftarAjuan
 * Used in: DaftarAjuan.jsx
 * 
 * @param {object} user - User object from AuthContext
 * @returns {boolean} True if user should see tab navigation
 */
export const shouldShowDaftarAjuanTabs = (user) => {
  return hasDaftarAjuanApprovalAuthority(user) || isHSEManager(user) || isFromKLDepartment(user);
};

// =============================================================================
// VERIFIKASI LAPANGAN PERMISSIONS
// =============================================================================

/**
 * Group constants for golongan filtering
 */
export const GOLONGAN_GROUPS = {
  LIMBAH_B3: 'limbah-b3',
  RECALL: 'recall',
  RECALL_PRECURSOR: 'recall-precursor'
};

/**
 * Check if user can see Verifikasi Lapangan card on Dashboard
 * Approvers (Manager, HSE, APJ) don't need this card as they have Pending Approval
 * Used in: Dashboard.jsx
 * 
 * @param {object} user - User object from AuthContext
 * @returns {boolean} True if user can see verifikasi lapangan card
 */
export const canSeeVerifikasiLapanganCard = (user) => {
  if (!user) return false;

  // Approvers don't see this card - they have Pending Approval
  if (hasDaftarAjuanApprovalAuthority(user)) {
    return false;
  }

  return true;
};

/**
 * Get the verifikasi lapangan data scope for a user
 * Determines which data the user can see based on their department/role
 * 
 * @param {object} user - User object from AuthContext
 * @returns {object} { scope: 'own'|'group'|'all', allowedGroups: string[], filterByBagian: boolean }
 */
export const getVerifikasiLapanganScope = (user) => {
  const normalizedUser = normalizeUser(user);
  if (!normalizedUser) {
    return { scope: 'none', allowedGroups: [], filterByBagian: false };
  }

  // KL users can see all data (only KL, not approvers)
  if (normalizedUser.emp_DeptID === KL_DEPARTMENT_ID) {
    return {
      scope: 'all',
      allowedGroups: [GOLONGAN_GROUPS.LIMBAH_B3, GOLONGAN_GROUPS.RECALL, GOLONGAN_GROUPS.RECALL_PRECURSOR],
      filterByBagian: false
    };
  }

  // QA users can see their own bagian data + all 'recall' group data
  if (normalizedUser.emp_DeptID === QA_DEPARTMENT_ID) {
    return {
      scope: 'bagian_plus_group',
      allowedGroups: [GOLONGAN_GROUPS.LIMBAH_B3, GOLONGAN_GROUPS.RECALL, GOLONGAN_GROUPS.RECALL_PRECURSOR],
      filterByBagian: true,
      additionalGroups: [GOLONGAN_GROUPS.RECALL]
    };
  }

  // PN1 users can see their own bagian data + all 'recall-precursor' group data
  if (normalizedUser.emp_DeptID === PN1_DEPARTMENT_ID) {
    return {
      scope: 'bagian_plus_group',
      allowedGroups: [GOLONGAN_GROUPS.LIMBAH_B3, GOLONGAN_GROUPS.RECALL, GOLONGAN_GROUPS.RECALL_PRECURSOR],
      filterByBagian: true,
      additionalGroups: [GOLONGAN_GROUPS.RECALL_PRECURSOR]
    };
  }

  // Regular users can only see data from their own department (bagian)
  return {
    scope: 'own',
    allowedGroups: [GOLONGAN_GROUPS.LIMBAH_B3, GOLONGAN_GROUPS.RECALL, GOLONGAN_GROUPS.RECALL_PRECURSOR],
    filterByBagian: true
  };
};

/**
 * Check if user can see Pembuatan BAP card on Dashboard
 * Approvers (Manager, HSE, APJ) don't need this card as they have Pending Approval
 * Used in: Dashboard.jsx
 * 
 * @param {object} user - User object from AuthContext
 * @returns {boolean} True if user can see pembuatan BAP card
 */
export const canSeePembuatanBAPCard = (user) => {
  if (!user) return false;

  // Approvers don't see this card - they have Pending Approval
  if (hasDaftarAjuanApprovalAuthority(user)) {
    return false;
  }

  return true;
};

/**
 * Get the Pembuatan BAP data scope for a user
 * Determines which data the user can see based on their department/role
 * 
 * @param {object} user - User object from AuthContext
 * @returns {object} { scope: 'own'|'group'|'all', allowedGroups: string[], filterByBagian: boolean }
 */
export const getPembuatanBAPScope = (user) => {
  const normalizedUser = normalizeUser(user);
  if (!normalizedUser) {
    return { scope: 'none', allowedGroups: [], filterByBagian: false };
  }

  // KL users can see all data (only KL, not approvers)
  if (normalizedUser.emp_DeptID === KL_DEPARTMENT_ID) {
    return {
      scope: 'all',
      allowedGroups: [GOLONGAN_GROUPS.LIMBAH_B3, GOLONGAN_GROUPS.RECALL, GOLONGAN_GROUPS.RECALL_PRECURSOR],
      filterByBagian: false
    };
  }

  // QA users can see their own bagian data + all 'recall' group data
  if (normalizedUser.emp_DeptID === QA_DEPARTMENT_ID) {
    return {
      scope: 'bagian_plus_group',
      allowedGroups: [GOLONGAN_GROUPS.LIMBAH_B3, GOLONGAN_GROUPS.RECALL, GOLONGAN_GROUPS.RECALL_PRECURSOR],
      filterByBagian: true,
      additionalGroups: [GOLONGAN_GROUPS.RECALL]
    };
  }

  // PN1 users can see their own bagian data + all 'recall-precursor' group data
  if (normalizedUser.emp_DeptID === PN1_DEPARTMENT_ID) {
    return {
      scope: 'bagian_plus_group',
      allowedGroups: [GOLONGAN_GROUPS.LIMBAH_B3, GOLONGAN_GROUPS.RECALL, GOLONGAN_GROUPS.RECALL_PRECURSOR],
      filterByBagian: true,
      additionalGroups: [GOLONGAN_GROUPS.RECALL_PRECURSOR]
    };
  }

  // Regular users can only see data from their own department (bagian)
  return {
    scope: 'own',
    allowedGroups: [GOLONGAN_GROUPS.LIMBAH_B3, GOLONGAN_GROUPS.RECALL, GOLONGAN_GROUPS.RECALL_PRECURSOR],
    filterByBagian: true
  };
};

// =============================================================================
// FIELD VERIFICATION QUICK ACCESS (from DataTable list)
// =============================================================================

/**
 * Check if the currently logged-in user has access to perform field verification
 * at any of the 4 verification roles (step 3).
 * 
 * A user qualifies when their department + job level matches at least one role:
 *   Role 1 – Pelaksana Pemohon   (pemohon dept, job level 7)
 *   Role 2 – Supervisor Pemohon  (pemohon dept, job level 5 or 6)
 *   Role 3 – Pelaksana HSE       (KL dept, job level 7)
 *   Role 4 – Supervisor HSE      (KL dept, job level 5 or 6)
 *
 * Because the "pemohon dept" depends on the request itself, here we only check
 * if the user's job level is 5, 6, or 7. The per-request filtering (does the
 * user's dept match the request's bagian?) is done at render time.
 *
 * Used in: DataTable.jsx
 *
 * @param {object} user – User object from AuthContext
 * @returns {boolean} True if user could potentially verify any request
 */
export const hasFieldVerificationAccess = (user) => {
  const normalizedUser = normalizeUser(user);
  if (!normalizedUser) return false;

  const jobLevel = normalizedUser.Job_LevelID;
  if (jobLevel === null || jobLevel === undefined) return false;

  // Only job levels 4, 5, 6, 7 participate in field verification
  return jobLevel === 4 || jobLevel === 5 || jobLevel === 6 || jobLevel === 7;
};

/**
 * Determine which verification role IDs the logged-in user can approve
 * for a specific permohonan (based on the request's bagian/department).
 *
 * AD1 and AD2 are treated as the same group for pemohon roles.
 *
 * @param {object} user – User from AuthContext (needs emp_DeptID, Job_LevelID)
 * @param {string} permohonanBagian – The bagian (department) of the permohonan
 * @returns {number[]} Array of eligible role IDs (1-4)
 */
export const getUserVerificationRoles = (user, permohonanBagian) => {
  const normalizedUser = normalizeUser(user);
  if (!normalizedUser) return [];

  const jobLevel = normalizedUser.Job_LevelID;
  if (jobLevel === null || jobLevel === undefined) return [];

  const userDept = normalizedUser.emp_DeptID; // already uppercased
  const reqDept = (permohonanBagian || '').toString().toUpperCase();

  const isADGroup = (d) => d === 'AD1' || d === 'AD2';

  const eligibleRoles = [];

  // HSE (KL) roles
  if (userDept === 'KL') {
    if (jobLevel === 7) eligibleRoles.push(3); // Pelaksana HSE
    if (jobLevel === 5 || jobLevel === 6) eligibleRoles.push(4); // Supervisor HSE
  }

  // Pemohon roles – user dept must match request's bagian
  if (reqDept && (userDept === reqDept || (isADGroup(userDept) && isADGroup(reqDept)))) {
    if (jobLevel === 7) eligibleRoles.push(1); // Pelaksana Pemohon
    if (jobLevel === 4 || jobLevel === 5 || jobLevel === 6) eligibleRoles.push(2); // Supervisor/AM Pemohon
  }

  return eligibleRoles;
};

/**
 * Job levels allowed to cancel an approved Verifikasi Lapangan slot.
 * Explicit allowlist (NOT a numeric `<= 6` rule), mirrors the backend:
 *   0 DIR, 1 PL, 2 HO, 3 MGR, 4 ASM, 5 SPV, 6 OFC   (7 STF is excluded)
 * Source: DMS SignerTable.jsx numeric scale, eValidasi pelaksanaAccess.js, LMS Controller.js.
 */
const VERIFICATION_CANCEL_LEVELS = { 0: 'DIR', 1: 'PL', 2: 'HO', 3: 'MGR', 4: 'ASM', 5: 'SPV', 6: 'OFC' };

/**
 * UI HINT ONLY: whether to show the "Batalkan verifikasi" button.
 * The backend re-checks the token identity (dept KL + allowlisted level + consistent
 * text level) and is the only authority. Null / empty / invalid levels are rejected
 * here instead of being coerced to 0.
 *
 * @param {object} user - User from AuthContext
 * @returns {boolean}
 */
export const canCancelVerification = (user) => {
  if (!user || !user.log_NIK) return false;

  const dept = typeof user.emp_DeptID === 'string' ? user.emp_DeptID.trim().toUpperCase() : '';
  if (dept !== 'KL') return false;

  const raw = user.Job_LevelID;
  let level = null;
  if (typeof raw === 'number' && Number.isInteger(raw)) level = raw;
  else if (typeof raw === 'string' && /^\s*\d{1,2}\s*$/.test(raw)) level = Number(raw.trim());
  if (level === null || !Object.prototype.hasOwnProperty.call(VERIFICATION_CANCEL_LEVELS, level)) return false;

  const text = user.emp_JobLevelID;
  if (text !== undefined && text !== null && String(text).trim() !== '') {
    if (String(text).trim().toUpperCase() !== VERIFICATION_CANCEL_LEVELS[level]) return false;
  }
  return true;
};

// =============================================================================
// ALL PERMOHONAN TAB PERMISSIONS
// =============================================================================

/**
 * Check if user can see All Permohonan tab ("Verifikasi & Pembuatan BAP" for non-KL)
 * - KL users: see this tab ("All Permohonan") with all statuses
 * - Non-KL, non-approvers: see this tab ("Verifikasi & Pembuatan BAP") with limited statuses
 * - Approvers (Manager, HSE, APJ): DON'T see this tab - they have Pending Approval instead
 * Used in: DaftarAjuan.jsx
 * 
 * @param {object} user - User object from AuthContext
 * @returns {boolean} True if user can see All Permohonan tab
 */
export const canSeeAllPermohonanTab = (user) => {
  if (!user) return false;

  // KL users always see this tab (All Permohonan)
  if (isFromKLDepartment(user)) {
    return true;
  }

  // Approvers don't see this tab - they have Pending Approval
  if (hasDaftarAjuanApprovalAuthority(user)) {
    return false;
  }

  // All other users see this tab (Verifikasi & Pembuatan BAP)
  return true;
};

/**
 * Get the allowed statuses for All Permohonan tab based on user
 * - KL: all statuses (null = no filter)
 * - Non-KL: only Verification and Pembuatan BAP
 * Used in: DaftarAjuan.jsx, DataTable.jsx
 * 
 * @param {object} user - User object from AuthContext
 * @returns {string[]|null} Array of allowed statuses, or null for all statuses
 */
export const getAllPermohonanAllowedStatuses = (user) => {
  const normalizedUser = normalizeUser(user);
  if (!normalizedUser) return [];

  // KL users can see all statuses
  if (normalizedUser.emp_DeptID === KL_DEPARTMENT_ID) {
    return null; // null means all statuses
  }

  // Non-KL users can only see Verification and Pembuatan BAP
  return ['Verification', 'Pembuatan BAP'];
};

/**
 * Get the All Permohonan data scope for a user
 * Same logic as Verifikasi/Pembuatan BAP scope
 * 
 * @param {object} user - User object from AuthContext
 * @returns {object} { scope, filterByBagian, additionalGroups, allowedStatuses }
 */
export const getAllPermohonanScope = (user) => {
  const normalizedUser = normalizeUser(user);
  if (!normalizedUser) {
    return { scope: 'none', filterByBagian: false, additionalGroups: [], allowedStatuses: [] };
  }

  // KL users can see all data and all statuses
  if (normalizedUser.emp_DeptID === KL_DEPARTMENT_ID) {
    return {
      scope: 'all',
      filterByBagian: false,
      additionalGroups: [],
      allowedStatuses: null // null = all statuses
    };
  }

  // QA users can see their own bagian data + all 'recall' group data
  // But only for Verification and Pembuatan BAP statuses
  if (normalizedUser.emp_DeptID === QA_DEPARTMENT_ID) {
    return {
      scope: 'bagian_plus_group',
      filterByBagian: true,
      additionalGroups: [GOLONGAN_GROUPS.RECALL],
      allowedStatuses: ['Verification', 'Pembuatan BAP']
    };
  }

  // PN1 users can see their own bagian data + all 'recall-precursor' group data
  // But only for Verification and Pembuatan BAP statuses
  if (normalizedUser.emp_DeptID === PN1_DEPARTMENT_ID) {
    return {
      scope: 'bagian_plus_group',
      filterByBagian: true,
      additionalGroups: [GOLONGAN_GROUPS.RECALL_PRECURSOR],
      allowedStatuses: ['Verification', 'Pembuatan BAP']
    };
  }

  // Regular users can only see data from their own department (bagian)
  // But only for Verification and Pembuatan BAP statuses
  return {
    scope: 'own',
    filterByBagian: true,
    additionalGroups: [],
    allowedStatuses: ['Verification', 'Pembuatan BAP']
  };
};

// =============================================================================
// UTILITY FUNCTIONS FOR UI
// =============================================================================

/**
 * Get all permissions for a user at once
 * Useful for components that need multiple permission checks
 * 
 * @param {object} user - User object from AuthContext
 * @returns {object} Object containing all permission flags
 */
export const getUserPermissions = (user) => {
  return {
    // Daftar Ajuan permissions
    hasDaftarAjuanApprovalAuthority: hasDaftarAjuanApprovalAuthority(user),

    // Berita Acara permissions
    hasBeritaAcaraApprovalAuthority: hasBeritaAcaraApprovalAuthority(user),

    // Department-based
    isFromKLDepartment: isFromKLDepartment(user),
    isFromQADepartment: isFromQADepartment(user),
    isFromPN1Department: isFromPN1Department(user),
    isHSEManager: isHSEManager(user),

    // Role-based
    isPemohon: isPemohon(user),
    isManager: isManager(user),
    isHSE: isHSE(user),
    isAPJ: isAPJ(user),
    isQA: isQA(user),
    isPL: isPL(user),
    isPJKPO: isPJKPO(user),

    // Combined
    canCreateAjuan: canCreateAjuan(user),
    canSubmitAjuan: canSubmitAjuan(user),
    canDeleteAjuan: canDeleteAjuan(user),
    canCreateBeritaAcaraByDeptLevel: (group) => canCreateBeritaAcaraByDeptLevel(user, group),
    shouldShowDaftarAjuanTabs: shouldShowDaftarAjuanTabs(user),

    // Verifikasi Lapangan & Pembuatan BAP
    canSeeVerifikasiLapanganCard: canSeeVerifikasiLapanganCard(user),
    verifikasiLapanganScope: getVerifikasiLapanganScope(user),
    canSeePembuatanBAPCard: canSeePembuatanBAPCard(user),
    pembuatanBAPScope: getPembuatanBAPScope(user),
  };
};

// =============================================================================
// LEGACY COMPATIBILITY ALIASES
// These are provided for backward compatibility during migration
// Consider removing after all components are updated
// =============================================================================

// =============================================================================
// DOWNLOAD LAMPIRAN PERMISSIONS
// =============================================================================

/**
 * Get the download lampiran scope for a user based on selected golongan group
 * Determines which bagian filter applies for each golongan group
 * 
 * Rules:
 * - KL: All bagian for all golongan groups
 * - QA: All bagian for 'recall', own bagian for 'limbah-b3' and 'recall-precursor'
 * - PN1: All bagian for 'recall-precursor', own bagian for 'limbah-b3' and 'recall'
 * - Others: Own bagian for all golongan groups
 * 
 * @param {object} user - User object from AuthContext
 * @param {string} golonganGroup - The selected golongan group ('limbah-b3', 'recall', 'recall-precursor')
 * @returns {object} { canAccessAllBagian: boolean, filterByBagian: boolean }
 */
export const getDownloadLampiranScopeForGroup = (user, golonganGroup) => {
  const normalizedUser = normalizeUser(user);
  if (!normalizedUser) {
    return { canAccessAllBagian: false, filterByBagian: true };
  }

  // KL users can access all bagian for all groups
  if (normalizedUser.emp_DeptID === KL_DEPARTMENT_ID) {
    return { canAccessAllBagian: true, filterByBagian: false };
  }

  // QA users: all bagian for 'recall', own bagian for others
  if (normalizedUser.emp_DeptID === QA_DEPARTMENT_ID) {
    if (golonganGroup === GOLONGAN_GROUPS.RECALL) {
      return { canAccessAllBagian: true, filterByBagian: false };
    }
    return { canAccessAllBagian: false, filterByBagian: true };
  }

  // PN1 users: all bagian for 'recall-precursor', own bagian for others
  if (normalizedUser.emp_DeptID === PN1_DEPARTMENT_ID) {
    if (golonganGroup === GOLONGAN_GROUPS.RECALL_PRECURSOR) {
      return { canAccessAllBagian: true, filterByBagian: false };
    }
    return { canAccessAllBagian: false, filterByBagian: true };
  }

  // All other users: own bagian for all groups
  return { canAccessAllBagian: false, filterByBagian: true };
};

/**
 * Get available golongan groups for download lampiran.
 * 
 * Visibility rules:
 * - KL department        → visible, multi-select, all groups
 * - APJ role + QA dept   → visible, single-select, only 'recall'
 * - APJ role + PN1 dept  → visible, single-select, only 'recall-precursor'
 * - Everyone else        → NOT visible
 * 
 * @param {object} user - User object from AuthContext
 * @returns {object} { visible: boolean, availableGroups: string[], canMultiSelect: boolean }
 */
export const getDownloadLampiranOptions = (user) => {
  const normalizedUser = normalizeUser(user);
  if (!normalizedUser) {
    return { visible: false, availableGroups: [], canMultiSelect: false };
  }

  const allGroups = [GOLONGAN_GROUPS.LIMBAH_B3, GOLONGAN_GROUPS.RECALL, GOLONGAN_GROUPS.RECALL_PRECURSOR];

  // KL users can multi-select and have access to all groups
  if (normalizedUser.emp_DeptID === KL_DEPARTMENT_ID) {
    return { visible: true, availableGroups: allGroups, canMultiSelect: true };
  }

  // Non-KL users: use the same dept + job level logic as "Tambah Berita Acara" button
  // (canCreateBeritaAcaraByDeptLevel). This checks BAP_CREATOR_DEPT_GROUP_MAP + BAP_CREATOR_ALLOWED_JOB_LEVELS.
  // e.g. QA (ofc/spv/mgr) → recall only, PN1 (ofc/spv/mgr) → recall-precursor only
  if (canCreateBeritaAcaraByDeptLevel(user)) {
    const deptGroups = BAP_CREATOR_DEPT_GROUP_MAP[normalizedUser.emp_DeptID] || [];
    return { visible: true, availableGroups: deptGroups, canMultiSelect: false };
  }

  // All other users cannot see download lampiran
  return { visible: false, availableGroups: [], canMultiSelect: false };
};

/**
 * @deprecated Use hasDaftarAjuanApprovalAuthority instead
 */
export const hasApprovalAuthority = hasDaftarAjuanApprovalAuthority;

/**
 * @deprecated Use hasBeritaAcaraApprovalAuthority instead  
 */
export const hasBeritaAcaraAuthority = hasBeritaAcaraApprovalAuthority;

/**
 * @deprecated Use isFromKLDepartment instead
 */
export const isFromKL = isFromKLDepartment;
