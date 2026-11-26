import request from "supertest";
import app from "../../app";


export async function getAuthToken(
email:string,
password:string
){

 const response =
 await request(app)
 .post("/api/auth/login")
 .send({

    email,

    password

 });


 return response.body.accessToken;

}