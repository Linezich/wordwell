import { db } from "../../prisma/db";


export async function createTestUser(
    data: {
        email: string;
        username: string;
        passwordHash?: string;
    }
) {

    return await db.orm.public.User.create({

        email: data.email,

        username: data.username,

        passwordHash:
            data.passwordHash ?? "test_hash"

    });

}