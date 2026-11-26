import {
 Router,
} from "express";
import { vocabularyAuthoringRouter } from "./authoring/authoring.routes.ts";
import { vocabularyCategoryRouter } from "./category.routes.ts";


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

 createWordController,

 getWordsController,
 listAdminWordsController,
 listLanguagesController,
 getVocabularyKnowledgeMapController,
 listVocabularyKnowledgeGroupController,

 getWordController,
 updateWordController,
 archiveWordController,
 archiveAllWordsController,
 publishWordController,
 getInventoryWordDetailController,
 listInventoryWordsController,
 removeWordFromInventoryController,
 saveWordToInventoryController,

} from "./vocabulary.controller.ts";



const router =
Router();

router.use(vocabularyAuthoringRouter);
router.use(vocabularyCategoryRouter);

router.post(
 "/inventory",
 authMiddleware,
 requirePermission("vocabulary.view"),
 asyncHandler(saveWordToInventoryController),
);

router.get(
 "/inventory",
 authMiddleware,
 requirePermission("vocabulary.view"),
 asyncHandler(listInventoryWordsController),
);

router.get(
"/inventory/:wordId",
 authMiddleware,
 requirePermission("vocabulary.view"),
 asyncHandler(getInventoryWordDetailController),
);

router.get(
 "/admin/words",
 authMiddleware,
 requirePermission("vocabulary.view"),
 asyncHandler(listAdminWordsController),
);

router.delete(
 "/admin/words",
 authMiddleware,
 requirePermission("vocabulary.delete_all"),
 asyncHandler(archiveAllWordsController),
);

router.get(
 "/knowledge-map",
 authMiddleware,
 requirePermission("vocabulary.view"),
 asyncHandler(getVocabularyKnowledgeMapController),
);

router.get(
 "/knowledge-map/groups/:group",
 authMiddleware,
 requirePermission("vocabulary.view"),
 asyncHandler(listVocabularyKnowledgeGroupController),
);

router.delete(
 "/inventory/:wordId",
 authMiddleware,
 requirePermission("vocabulary.view"),
 asyncHandler(removeWordFromInventoryController),
);



router.get(

 "/words",

 authMiddleware,

 requirePermission(
  "vocabulary.view"
 ),

 asyncHandler(
  getWordsController
 )

);

router.get(
 "/languages",
 authMiddleware,
 requirePermission("vocabulary.view"),
 asyncHandler(listLanguagesController),
);



router.get(

 "/words/:id",

 authMiddleware,

 requirePermission(
  "vocabulary.view"
 ),

 asyncHandler(
  getWordController
 )

);



router.post(

 "/words",

 authMiddleware,

 requirePermission(
  "vocabulary.create"
 ),

 asyncHandler(
  createWordController
 )

);

router.patch(
 "/words/:id/publish",
 authMiddleware,
 requirePermission("vocabulary.publish"),
 asyncHandler(publishWordController),
);

router.patch(
 "/words/:id",
 authMiddleware,
 requirePermission("vocabulary.edit"),
 asyncHandler(updateWordController),
);

router.delete(
 "/words/:id",
 authMiddleware,
 requirePermission("vocabulary.delete"),
 asyncHandler(archiveWordController),
);



export default router;
