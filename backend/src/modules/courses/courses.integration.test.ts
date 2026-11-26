import "dotenv/config";

import { randomUUID } from "node:crypto";

import request from "supertest";

import {
  describe,
  it,
  expect,
  beforeEach,
} from "vitest";


import app from "../../app";


import {
  assignRole,
} from "../../tests/helpers/assign-test-role";


import {
  cleanupDatabase,
} from "../../tests/helpers/cleanup";



describe(
"Course Module",
() => {


  let accessToken:string;



  beforeEach(async () => {


    accessToken = "";



    await cleanupDatabase();



    const uniqueValue =
      randomUUID()
      .replaceAll("-", "");



    const password =
      "password123";



    const credentials = {

      email:
      `course-${uniqueValue}@test.com`,


      username:
      `course_${uniqueValue.slice(0,12)}`,


      password,


      firstName:
      "Course",


      lastName:
      "Test",

    };




    const registerResponse =
      await request(app)

      .post(
        "/api/auth/register",
      )

      .send(credentials);



    expect(
      registerResponse.status,
    )
    .toBe(201);



    const userId =
      registerResponse.body.user.id;



    expect(userId)
    .toEqual(
      expect.any(String),
    );




    await assignRole(
      userId,
      "EDITOR",
    );





    const loginResponse =
      await request(app)

      .post(
        "/api/auth/login",
      )

      .send({

        email:
        credentials.email,


        password,

      });




    expect(
      loginResponse.status,
    )
    .toBe(200);



    expect(
      loginResponse.body.accessToken,
    )
    .toEqual(
      expect.any(String),
    );



    accessToken =
      loginResponse.body.accessToken;



  });






  describe(
  "POST /api/courses",
  () => {


    it(
    "should create a course",
    async () => {



      const response =
        await request(app)

        .post(
          "/api/courses",
        )

        .set(
          "Authorization",
          `Bearer ${accessToken}`,
        )

        .send({

          title:
          "English Beginner Course",


          description:
          "A1 English course",


          level:
          "A1",

        });



      expect(
        response.status,
      )
      .toBe(201);



      expect(
        response.body.id,
      )
      .toEqual(
        expect.any(String),
      );



      expect(
        response.body.title,
      )
      .toBe(
        "English Beginner Course",
      );


    });


  });








  describe(
  "GET /api/courses",
  () => {


    it(
    "should return courses",
    async () => {



      const createResponse =
        await request(app)

        .post(
          "/api/courses",
        )

        .set(
          "Authorization",
          `Bearer ${accessToken}`,
        )

        .send({

          title:
          "English Course",


          description:
          "Test course",


          level:
          "A1",

        });




      expect(
        createResponse.status,
      )
      .toBe(201);




      const response =
        await request(app)

        .get(
          "/api/courses",
        )

        .set(
          "Authorization",
          `Bearer ${accessToken}`,
        );




      expect(
        response.status,
      )
      .toBe(200);



      expect(
        response.body,
      )
      .toEqual(
        expect.arrayContaining([
          expect.objectContaining({

            id:
            createResponse.body.id,


            title:
            "English Course",

          }),
        ]),
      );



    });


  });









  describe(
  "GET /api/courses/:id",
  () => {


    it(
    "should return one course",
    async () => {



      const createResponse =
        await request(app)

        .post(
          "/api/courses",
        )

        .set(
          "Authorization",
          `Bearer ${accessToken}`,
        )

        .send({

          title:
          "Intermediate English",


          description:
          "B1 course",


          level:
          "B1",

        });




      expect(
        createResponse.status,
      )
      .toBe(201);



      const courseId =
        createResponse.body.id;





      const response =
        await request(app)

        .get(
          `/api/courses/${courseId}`,
        )

        .set(
          "Authorization",
          `Bearer ${accessToken}`,
        );




      expect(
        response.status,
      )
      .toBe(200);



      expect(
        response.body.id,
      )
      .toBe(courseId);



    });


  });








  describe(
  "Validation",
  () => {


    it(
    "should reject invalid course",
    async () => {



      const response =
        await request(app)

        .post(
          "/api/courses",
        )

        .set(
          "Authorization",
          `Bearer ${accessToken}`,
        )

        .send({

          title:"",

        });




      expect(
        response.status,
      )
      .toBe(400);



    });


  });









  describe(
  "Not Found",
  () => {


    it(
    "should return 404 for missing course",
    async () => {


      const missingCourseId =
        randomUUID();



      const response =
        await request(app)

        .get(
          `/api/courses/${missingCourseId}`,
        )

        .set(
          "Authorization",
          `Bearer ${accessToken}`,
        );




      expect(
        response.status,
      )
      .toBe(404);



    });


  });



});