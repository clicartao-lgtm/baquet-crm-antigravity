/**
 * Utilitários de Segurança para o DeFi Portfolio Tracker
 * Foco: Prevenção de injeção e sanitização de inputs locais.
 */

/**
 * Valida se a string tem formato de endereço Ethereum válido.
 * Formato esperado: '0x' seguido por 40 caracteres hexadecimais.
 * @param {string} address 
 * @returns {boolean}
 */
export const isValidEthAddress = (address) => {
  if (!address || typeof address !== 'string') return false;
  return /^(0x)?[0-9a-fA-F]{40}$/.test(address.trim());
};

/**
 * Valida se a string tem formato de endereço Solana válido.
 * Formato esperado: Base58 (32 a 44 caracteres).
 * @param {string} address 
 * @returns {boolean}
 */
export const isValidSolAddress = (address) => {
  if (!address || typeof address !== 'string') return false;
  // Endereços Solana usam codificação Base58. 
  // Caracteres Base58 válidos: 1-9, A-H, J-N, P-Z, a-k, m-z
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address.trim());
};

/**
 * Função utilitária geral de sanitização.
 * Remove caracteres de tags HTML para evitar XSS local.
 * @param {string} input 
 * @returns {string}
 */
export const sanitizeInput = (input) => {
  if (!input || typeof input !== 'string') return '';
  return input.replace(/[<>]/g, '').trim();
};
