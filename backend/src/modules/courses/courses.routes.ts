import {
 Router,
} from "express";


import {
 authMiddleware,
} from "../../middleware/authenticate.ts";


import {
 requirePermission,
} from "../../middleware/require-permission.ts";


import {
 asyncHandler,
} from "../../utils/async-handler.ts";


import {
 createCourseController,
 getCoursesController,
 getCourseController,
 updateCourseController,
 publishCourseController,
} from "./courses.controller.ts";
import { courseModulesByCourseRouter } from "./modules/course-module/course-module.routes.ts";
import { courseCollaborationRouter } from "./course-collaboration.routes.ts";
import { enrollController, getCourseAccessController, updateCourseAccessController } from "./course-lifecycle.controller.ts";



const router =
Router();

router.use(
 "/:courseId/modules",
 courseModulesByCourseRouter,
);
router.use(courseCollaborationRouter);

router.post("/:id/enroll", authMiddleware, requirePermission("course.view"), asyncHandler(enrollController));
router.get("/:id/access", authMiddleware, requirePermission("course.view"), asyncHandler(getCourseAccessController));
router.patch("/:id/access", authMiddleware, requirePermission("course.edit"), asyncHandler(updateCourseAccessController));



router.get(
 "/",
 authMiddleware,
 requirePermission(
   "course.view"
 ),
 asyncHandler(
   getCoursesController
 )
);



router.get(
 "/:id",
 authMiddleware,
 requirePermission(
   "course.view"
 ),
 asyncHandler(
   getCourseController
 )
);



router.post(
 "/",
 authMiddleware,
 requirePermission(
   "course.create"
 ),
 asyncHandler(
   createCourseController
 )
);

router.patch(
 "/:id",
 authMiddleware,
 requirePermission("course.edit"),
 asyncHandler(updateCourseController),
);

router.post(
 "/:id/publish",
 authMiddleware,
 requirePermission("course.view"),
 asyncHandler(publishCourseController),
);



export default router;
