import { useState, useEffect } from 'react';
import { fetchUSDToAEDRate, convertUSDToAED, formatAED, convertAndFormatUSDToAED } from '../utils/currency';

/**
 * Custom hook for currency conversion
 * Fetches and manages USD to AED exchange rates
 */
export const useCurrency = () => {
  const [exchangeRate, setExchangeRate] = useState(3.67); // Default rate
  const [isLoadingRate, setIsLoadingRate] = useState(true);
  const [rateError, setRateError] = useState(null);

  // Fetch exchange rate on component mount
  useEffect(() => {
    const loadExchangeRate = async () => {
      try {
        setIsLoadingRate(true);
        const rate = await fetchUSDToAEDRate();
        setExchangeRate(rate);
        setRateError(null);
      } catch (error) {
        console.error('Failed to load exchange rate:', error);
        setRateError(error.message);
        // Use default rate on error
        setExchangeRate(3.67);
      } finally {
        setIsLoadingRate(false);
      }
    };

    loadExchangeRate();
  }, []);

  return {
    exchangeRate,
    isLoadingRate,
    rateError,
    // Helper functions
    convertUSD: (usdAmount) => convertUSDToAED(usdAmount, exchangeRate),
    formatAED: (value) => formatAED(value),
    convertAndFormat: (usdAmount) => convertAndFormatUSDToAED(usdAmount, exchangeRate),
    // Helper to get formatted USD price
    formatUSD: (value) => `$${parseFloat(value).toFixed(2)}`,
  };
};

/**
 * Helper function to convert USD to AED directly
 * Useful for quick conversions without state management
 */
export const useUSDToAED = async (usdAmount) => {
  const rate = await fetchUSDToAEDRate();
  return convertUSDToAED(usdAmount, rate);
};
