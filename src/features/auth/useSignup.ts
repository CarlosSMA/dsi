import { useState } from 'react';

import { AuthService } from '@/src/services/auth-service';

import type { SignupFormData } from './signupSchema';

export function useSignup() {
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(data: SignupFormData): Promise<boolean> {
    setError(null);

    try {
      await AuthService.registerUser({
        nome: data.nome,
        email: data.email,
        cpf: data.cpf,
        senha: data.senha,
        tipo: data.tipo,
        numeroMatricula: data.numeroMatricula,
      });
      return true;
    } catch (err) {
      const errorMessage = AuthService.translateFirebaseError(err);
      setError(errorMessage);
      return false;
    }
  }

  return { error, handleSubmit };
}
