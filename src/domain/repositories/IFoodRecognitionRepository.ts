import { RecognitionResult } from '../entities/RecognitionResult';
import { Result } from '../common/Result';
import { Failure } from '../common/Failure';

export interface IFoodRecognitionRepository {
  recognizeDish(
    imageUri: string,
    imageBase64?: string,
    mimeType?: string
  ): Promise<Result<RecognitionResult[], Failure>>;
}
