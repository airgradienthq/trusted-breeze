import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsISO8601,
  IsInt,
  IsObject,
  Min,
  ValidateNested,
} from 'class-validator';

export class MeasurementIdentifierDto {
  @IsInt()
  @Min(1)
  locationId: number;

  @IsISO8601({ strict: true })
  measuredAt: string;
}

export class ValidationBatchDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(1000)
  @ValidateNested({ each: true })
  @Type(() => MeasurementIdentifierDto)
  measurements: MeasurementIdentifierDto[];
}

export class NeighborListDto {
  @IsInt()
  @Min(1)
  locationId: number;

  @IsArray()
  @ArrayMaxSize(20)
  @IsInt({ each: true })
  @Min(1, { each: true })
  neighborIds: number[];
}

export class NeighborUpdateDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(1000)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => NeighborListDto)
  locations: NeighborListDto[];
}
