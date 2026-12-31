import { randomUUID } from 'crypto';
import { prisma } from '@whats-up-addis/database';
import { RegisterInput, LoginInput } from '@whats-up-addis/shared';
import { hashPassword, verifyPassword } from '../utils/password.js';
import { generateToken } from '../utils/jwt.js';
import { AppError } from '../middleware/error-handler.js';

export class AuthService {
  async register(data: RegisterInput) {
    const existingUser = await prisma.user.findUnique({
      where: { email: data.email.toLowerCase() },
    });

    if (existingUser) {
      throw new AppError(400, 'Email already registered');
    }

    const passwordHash = await hashPassword(data.password);

    // The user and its credential account live in the Better Auth tables.
    // Emails are stored lower-cased, as Better Auth looks them up that way.
    const user = await prisma.user.create({
      data: {
        email: data.email.toLowerCase(),
        name: data.name,
        accounts: {
          create: {
            accountId: randomUUID(),
            providerId: 'credential',
            password: passwordHash,
          },
        },
      },
    });

    const token = generateToken({
      id: user.id,
      email: user.email,
      role: user.role,
    });

    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      },
      tokens: {
        accessToken: token,
        expiresIn: process.env.JWT_EXPIRES_IN || '7d',
      },
    };
  }

  async login(data: LoginInput) {
    const user = await prisma.user.findUnique({
      where: { email: data.email.toLowerCase() },
      include: {
        accounts: { where: { providerId: 'credential' }, take: 1 },
      },
    });
    const storedHash = user?.accounts[0]?.password;

    if (!user || !storedHash) {
      throw new AppError(401, 'Invalid credentials');
    }

    const isPasswordValid = await verifyPassword(storedHash, data.password);

    if (!isPasswordValid) {
      throw new AppError(401, 'Invalid credentials');
    }

    const token = generateToken({
      id: user.id,
      email: user.email,
      role: user.role,
    });

    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      },
      tokens: {
        accessToken: token,
        expiresIn: process.env.JWT_EXPIRES_IN || '7d',
      },
    };
  }
  async getAllUsers() {
    const users = await prisma.user.findMany({
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return users;
  }
  async getMe(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!user) {
      throw new AppError(404, 'User not found');
    }

    return user;
  }
}
