import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import { collection, doc, getDocs, query, setDoc, where } from 'firebase/firestore';

import type { UserRole } from '@/src/types';

import { auth, db } from './firebase';

export interface RegisterUserInput {
  nome: string;
  email: string;
  cpf: string;
  senha: string;
  tipo: UserRole;
  numeroMatricula?: string;
}

/**
 * Serviço de Autenticação e Recuperação de Acesso (POO).
 *
 * Centraliza operações de login por CPF, cadastro com validação de unicidade,
 * envio de recuperação de senha e tradução de erros do Firebase Auth.
 */
export class AuthService {
  private static readonly CPF_LENGTH = 11;

  private static formatCpf(value: string): string {
    const digits = value.replace(/\D/g, '').slice(0, AuthService.CPF_LENGTH);
    if (digits.length !== AuthService.CPF_LENGTH) return digits;
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
  }

  private static async findEmailByCpf(cleanCpf: string): Promise<string> {
    const formattedCpf = AuthService.formatCpf(cleanCpf);
    const candidates = Array.from(new Set([cleanCpf, formattedCpf]));

    const usersRef = collection(db, 'usuarios');
    const userQuery = query(usersRef, where('cpf', 'in', candidates));
    const querySnapshot = await getDocs(userQuery);

    if (querySnapshot.empty) {
      throw new Error('Nenhum usuário cadastrado com este CPF.');
    }

    const userData = querySnapshot.docs[0].data();
    const email = userData.email;

    if (!email) {
      throw new Error('Usuário cadastrado com este CPF não possui e-mail vinculado.');
    }

    return email;
  }

  /**
   * Traduz códigos de erro do Firebase Auth para mensagens amigáveis em português.
   */
  public static translateFirebaseError(error: unknown): string {
    if (typeof error === 'object' && error !== null && 'code' in error) {
      const code = (error as { code: string }).code;

      switch (code) {
        case 'auth/invalid-credential':
        case 'auth/wrong-password':
          return 'CPF ou senha incorretos.';
        case 'auth/user-not-found':
          return 'Nenhum usuário cadastrado com estas credenciais.';
        case 'auth/invalid-email':
          return 'Formato de e-mail inválido.';
        case 'auth/user-disabled':
          return 'Esta conta foi desativada. Entre em contato com o suporte.';
        case 'auth/too-many-requests':
          return 'Muitas tentativas consecutivas. Tente novamente mais tarde.';
        case 'auth/network-request-failed':
          return 'Falha de conexão. Verifique sua internet.';
        case 'auth/email-already-in-use':
          return 'Já existe uma conta cadastrada com este email.';
        case 'auth/weak-password':
          return 'A senha é muito fraca.';
        default:
          break;
      }
    }

    if (error instanceof Error) {
      return error.message;
    }

    return 'Ocorreu um erro ao processar sua solicitação. Tente novamente.';
  }

  /**
   * Autentica o usuário no Firebase Auth buscando o e-mail cadastrado a partir do CPF no Firestore.
   */
  public static async loginWithCpf(cpf: string, senha: string): Promise<void> {
    const cleanCpf = cpf.replace(/\D/g, '');
    const email = await AuthService.findEmailByCpf(cleanCpf);
    await signInWithEmailAndPassword(auth, email, senha);
  }

  /**
   * Cadastra um novo usuário no Firebase Auth e cria seu documento em `usuarios` no Firestore.
   */
  public static async registerUser({
    nome,
    email,
    cpf,
    senha,
    tipo,
    numeroMatricula,
  }: RegisterUserInput): Promise<void> {
    const cleanCpf = cpf.replace(/\D/g, '');
    const formattedCpf = AuthService.formatCpf(cleanCpf);

    const usersRef = collection(db, 'usuarios');
    const cpfQuery = query(usersRef, where('cpf', 'in', [cleanCpf, formattedCpf]));
    const existing = await getDocs(cpfQuery);

    if (!existing.empty) {
      throw new Error('Já existe uma conta cadastrada com este CPF.');
    }

    const credential = await createUserWithEmailAndPassword(auth, email, senha);

    await setDoc(doc(db, 'usuarios', credential.user.uid), {
      nome,
      email,
      cpf: formattedCpf,
      role: tipo,
      ...(tipo === 'agente' ? { numero_matricula: numeroMatricula } : {}),
      dataCriacao: new Date(),
      dataAtualizacao: new Date(),
    });

    // Encerra a sessão criada automaticamente pelo cadastro para que o usuário
    // precise entrar novamente na tela de login.
    await signOut(auth);
  }

  /**
   * Envia e-mail de redefinição de senha via Firebase Auth a partir de um e-mail ou CPF informado.
   * Retorna o e-mail de destino para confirmação visual ao usuário.
   */
  public static async sendPasswordResetInstructions(identifier: string): Promise<string> {
    const trimmed = identifier.trim();

    if (!trimmed) {
      throw new Error('Informe seu e-mail ou CPF cadastrado.');
    }

    // Caso 1: O usuário digitou diretamente o e-mail
    if (trimmed.includes('@')) {
      await sendPasswordResetEmail(auth, trimmed);
      return trimmed;
    }

    // Caso 2: O usuário digitou o CPF (com ou sem máscara)
    const cleanCpf = trimmed.replace(/\D/g, '');
    if (cleanCpf.length !== AuthService.CPF_LENGTH) {
      throw new Error('Informe um e-mail válido ou um CPF com 11 dígitos.');
    }

    const targetEmail = await AuthService.findEmailByCpf(cleanCpf);
    await sendPasswordResetEmail(auth, targetEmail);
    return targetEmail;
  }
}
