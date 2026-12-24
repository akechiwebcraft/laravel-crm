/**
 * Talentory Service client — the talent / skills / L&D domain (Step 22): a
 * person's skills and skill claims, learning items, role and competency
 * framework, assessments and an overall progress rollup. Maps to the gateway
 * `talentory` upstream (`/talentory`).
 */
import type { ApiClient } from '../core/api-client';
import type { ApiResponse } from '../core/types';
import type {
  Assessment,
  Competency,
  JobRole,
  LearningItem,
  SkillClaim,
  TalentProgress,
  TalentSkill,
} from './models';

export class TalentoryService {
  constructor(private readonly client: ApiClient) {}

  skills(): Promise<ApiResponse<TalentSkill[]>> {
    return this.client.get<TalentSkill[]>('/talentory/skills');
  }

  claims(): Promise<ApiResponse<SkillClaim[]>> {
    return this.client.get<SkillClaim[]>('/talentory/claims');
  }

  submitClaim(body: { skill: string; level?: number; evidence?: string }): Promise<ApiResponse<SkillClaim>> {
    return this.client.post<SkillClaim>('/talentory/claims', body);
  }

  learning(): Promise<ApiResponse<LearningItem[]>> {
    return this.client.get<LearningItem[]>('/talentory/learning');
  }

  roles(): Promise<ApiResponse<JobRole[]>> {
    return this.client.get<JobRole[]>('/talentory/roles');
  }

  competencies(): Promise<ApiResponse<Competency[]>> {
    return this.client.get<Competency[]>('/talentory/competencies');
  }

  assessments(): Promise<ApiResponse<Assessment[]>> {
    return this.client.get<Assessment[]>('/talentory/assessments');
  }

  progress(): Promise<ApiResponse<TalentProgress>> {
    return this.client.get<TalentProgress>('/talentory/progress');
  }
}
