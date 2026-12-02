import { useState } from 'react';

import { AuthService } from '@/src/services/auth-service';

import type { ForgotPasswordFormData } from './forgotPasswordSchema';

export function useForgotPassword() {
  const [error, setError] = useState<string | null>(null);
  const [successEmail, setSuccessEmail] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);

  async function handleResetPassword({ identificador }: ForgotPasswordFormData): Promise<boolean> {
    setError(null);

    try {
      const email = await AuthService.sendPasswordResetInstructions(identificador);
      setSuccessEmail(email);
      setIsSuccess(true);
      return true;
    } catch (err) {
      const errorMessage = AuthService.translateFirebaseError(err);
      setError(errorMessage);
      setIsSuccess(false);
      return false;
    }
  }

  function resetState() {
    setError(null);
    setSuccessEmail(null);
    setIsSuccess(false);
  }

  return {
    error,
    successEmail,
    isSuccess,
    handleResetPassword,
    resetState,
  };
}
