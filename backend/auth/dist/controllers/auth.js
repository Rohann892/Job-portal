import { TryCatch } from "../utils/tryCatch.js";
import ErrorHandler from "../utils/errorhandler.js";
import { sql } from "../utils/db.js";
import bcrypt from "bcrypt";
import getBuffer from "../utils/buffer.js";
import axios from "axios";
import jwt from "jsonwebtoken";
export const registerUser = TryCatch(async (req, res, next) => {
    const { name, email, password, role, number, bio } = req.body;
    if (!name || !email || !password || !role || !number) {
        throw new ErrorHandler(400, "All fields are necessary");
    }
    const existingUser = await sql `SEELCT user_id FROM users WHERE email = ${email}`;
    if (existingUser.length > 0) {
        throw new ErrorHandler(409, "User already exists with this email");
    }
    const hashedPassword = await bcrypt.hash(password, 10);
    let registeredUser;
    if (role === "recruiter") {
        const [user] = await sql `INSERT INTO users (name, email, password, phone_number, role) VALUES (${name}, ${email}, ${hashedPassword}, ${number}, 'recruiter') RETURNING user_id, name, email, phone_number, role, created_at`;
        registeredUser = user;
    }
    else if (role === "jobseeker") {
        const file = req.file;
        if (!file) {
            throw new ErrorHandler(400, "Resume is required for jobseeker");
        }
        const fileBuffer = getBuffer(file);
        if (!fileBuffer || !fileBuffer.content) {
            throw new ErrorHandler(500, "Failed to generate the buffer");
        }
        const { data } = await axios.post(`${process.env.UPLOAD_SERVICE}/api/util/upload`, {
            buffer: fileBuffer.content,
        });
        const [user] = await sql `INSERT INTO users (name, email, password, phone_number, role, bio, resume, resume_public_id) VALUES (${name}, ${email}, ${hashedPassword}, ${number}, ${bio}, ${data.url}, ${data.public_id}, 'jobseeker') RETURNING user_id, name, email, phone_number, role, bio,resume, created_at`;
        registeredUser = user;
    }
    const token = jwt.sign({ id: registeredUser?.user_id }, process.env.JWT_SECRET, { expiresIn: "15d" });
    res.cookie("bearer", token, {
        httpOnly: true,
        maxAge: 15 * 24 * 60 * 60 * 1000,
        secure: true,
        sameSite: "strict",
    });
    res.json({ message: "user Registered", registeredUser, token });
});
// loign user api
export const loginUser = TryCatch(async (req, res, next) => {
    const { email, password } = req.body;
    if (!email || !password) {
        throw new ErrorHandler(400, "All fields are required to loign");
    }
    const user = await sql `
  SELECT u.user_id, u.name, u,email, u.password u.phoone_number u.role, u.bio, u.resume, u.profile_pic u.subscription ARRAY_AGG(s.name) FILTER (WHERE s.name IS NOT NULL) as skills FROM  users u LEFT JOIN user_skills us ON us.user_id = u.user_id LEFT JOIN skills s ON s.skill_id = us.skill_id WHERE u.email = ${email} GROUP BY u.user_id;
  `;
    if (user.length === 0) {
        throw new ErrorHandler(404, "User not found");
    }
    const userObject = user[0];
    const matchedPassword = await bcrypt.compare(password, userObject.password);
    if (!matchedPassword) {
        throw new ErrorHandler(401, "Invalid Credentails");
    }
    userObject.skills = userObject.skills || [];
    delete userObject.password;
    const token = jwt.sign({ id: userObject.user_id }, process.env.JWT_SECRET, { expiresIn: "15d" });
    res.cookie("bearer", token, {
        httpOnly: true,
        maxAge: 15 * 24 * 60 * 60 * 1000,
        secure: true,
        sameSite: "strict",
    });
    res.json({ message: "user logged in", userObject, token });
});
