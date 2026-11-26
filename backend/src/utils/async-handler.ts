import type {
  Request,
  Response,
  NextFunction,
} from "express";

export type AsyncController<
  Req extends Request = Request
> = (
  req: Req,
  res: Response,
  next: NextFunction,
) => Promise<void>;


export function asyncHandler<
  Req extends Request = Request
>(
  fn: AsyncController<Req>,
) {

  
  return (
    req: Request,
    res: Response,
    next: NextFunction,
  ): void => {

    Promise
      .resolve(
        fn(
          req as Req,
          res,
          next,
        ),
      )
      .catch(next);

  };

}