// Exchange rate cache
let exchangeRateCache = null;
let cacheTimestamp = null;
const CACHE_DURATION = 60 * 60 * 1000; // 1 hour in milliseconds

// SAATHI shows costs in Indian Rupees. Function names still say AED for compatibility.
// Default rate (1 USD ≈ 88 INR), override with VITE_USD_TO_INR_RATE
const DEFAULT_USD_TO_AED_RATE = 88;

/**
 * Fetch current USD to AED exchange rate
 * Uses VITE_USD_TO_INR_RATE or the default rate (no outside API call)
 */
export const fetchUSDToAEDRate = async () => {
  const now = Date.now();

  // Return cached rate if still valid
  if (exchangeRateCache && cacheTimestamp && now - cacheTimestamp < CACHE_DURATION) {
    return exchangeRateCache;
  }

  // SAATHI runs inside the department network: no call to outside exchange-rate APIs.
  // Set VITE_USD_TO_INR_RATE at build time to change the rate.
  const configured = Number(import.meta.env.VITE_USD_TO_INR_RATE);
  exchangeRateCache = configured > 0 ? configured : DEFAULT_USD_TO_AED_RATE;
  cacheTimestamp = now;
  return exchangeRateCache;
};

/**
 * Convert USD amount to AED
 * @param {number} usdAmount - Amount in USD
 * @param {number} rate - Exchange rate (optional, will fetch if not provided)
 * @returns {number} Amount in AED
 */
export const convertUSDToAED = (usdAmount, rate = null) => {
  if (!rate) {
    rate = exchangeRateCache || DEFAULT_USD_TO_AED_RATE;
  }
  return usdAmount * rate;
};

/**
 * Format currency value with AED symbol
 * @param {number} value - Value in AED
 * @param {number} decimals - Number of decimal places (default: 2)
 * @returns {string} Formatted string like "AED 367.00"
 */
export const formatAED = (value, decimals = 2) => {
  const formatted = parseFloat(value).toFixed(decimals);
  return `₹${Number(formatted).toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
};

/**
 * Format currency value with USD symbol
 * @param {number} value - Value in USD
 * @param {number} decimals - Number of decimal places (default: 2)
 * @returns {string} Formatted string like "$36.70"
 */
export const formatUSD = (value, decimals = 2) => {
  const formatted = parseFloat(value).toFixed(decimals);
  return `$${formatted}`;
};

/**
 * Convert and format USD to AED
 * @param {number} usdAmount - Amount in USD
 * @param {number} rate - Exchange rate (optional)
 * @returns {string} Formatted AED string like "AED 367.00"
 */
export const convertAndFormatUSDToAED = (usdAmount, rate = null) => {
  const aedAmount = convertUSDToAED(usdAmount, rate);
  return formatAED(aedAmount);
};

/**
 * Get the current exchange rate from cache or default
 * @returns {number} Exchange rate
 */
export const getExchangeRate = () => {
  return exchangeRateCache || DEFAULT_USD_TO_AED_RATE;
};

/**
 * Clear the exchange rate cache
 */
export const clearExchangeRateCache = () => {
  exchangeRateCache = null;
  cacheTimestamp = null;
};
