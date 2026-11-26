import type {
  Request,
  Response,
} from "express";

export function basicProgressController(
  _req: Request,
  res: Response,
): void {
                // console.log(_req);

  res.status(200).json({
    message:
      "Basic progress access granted",
  });
}

export function mentorChatController(
  _req: Request,
  res: Response,
): void {
  res.status(200).json({
    message:
      "Mentor chat access granted",
  });
}