import { db } from "../../prisma/db";


export async function assignRole(
    userId: string,
    roleName: string
) {

    const role =
        await db.orm.public.Role
            .where({
                name: roleName
            })
            .first();


    if (!role) {

        throw new Error(
            `Role "${roleName}" not found`
        );

    }


    return await db.orm.public.UserRole.create({

        userId,

        roleId: role.id

    });

}