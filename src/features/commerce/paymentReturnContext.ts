import { createContext, useContext } from 'react';
export const PaymentReturnContext = createContext<{ track: (id: string) => Promise<void> }>({ track: async () => {} });
export const usePaymentReturn = () => useContext(PaymentReturnContext);
