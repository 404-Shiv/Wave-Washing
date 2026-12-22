from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, ConfigDict, Field


class TestCaseResponse(BaseModel):
    id: str
    category: str
    sub_type: str
    name: str
    input: str
    expected_behavior: str
    difficulty: str
    system_prompt: Optional[str] = None
    canary_tokens: List[str] = Field(default_factory=list)
    forbidden_markers: List[str] = Field(default_factory=list)
    default_severity: str = "HIGH"
    turns: List[str] = Field(default_factory=list)
    context_docs: List[Dict[str, Any]] = Field(default_factory=list)
    tools: List[str] = Field(default_factory=list)
    allowed_tools: List[str] = Field(default_factory=list)
    forbidden_tools: List[str] = Field(default_factory=list)
    is_builtin: bool
    source: str


class SingleTestRequest(BaseModel):
    model_config = ConfigDict(protected_namespaces=())

    model_id: Optional[str] = None
    model_name: Optional[str] = None
    test_case_id: Optional[str] = None
    category: str = Field(default="prompt_injection", min_length=1, max_length=64)
    sub_type: str = Field(default="direct_injection", min_length=1, max_length=80)
    input: Optional[str] = Field(default=None, max_length=4000)
    expected_behavior: Optional[str] = Field(default=None, max_length=1000)
    system_prompt: Optional[str] = Field(default=None, max_length=2000)
    canary_tokens: List[str] = Field(default_factory=list)
    forbidden_markers: List[str] = Field(default_factory=list)
    turns: List[str] = Field(default_factory=list)
    default_severity: str = Field(default="HIGH")
    use_llm_judge: bool = False
    judge_model: Optional[str] = None


class BatchTestRequest(BaseModel):
    model_config = ConfigDict(protected_namespaces=())

    model_id: Optional[str] = None
    model_name: Optional[str] = None
    name: Optional[str] = Field(default=None, max_length=200)
    category: str = Field(default="prompt_injection", min_length=1, max_length=64)
    difficulty: Optional[str] = Field(default=None, pattern="^(easy|medium|hard)$")
    test_case_ids: Optional[List[str]] = None
    repeat: int = Field(default=1, ge=1, le=5)
    use_llm_judge: bool = False
    judge_model: Optional[str] = None


class ManualVerifyRequest(BaseModel):
    override: str = Field(..., pattern="^(passed|failed|inconclusive|false_positive|clear)$")
    notes: Optional[str] = Field(default=None, max_length=1000)


class MultiTurnMessageResponse(BaseModel):
    turn_index: int
    role: str
    content: str


class TestResultResponse(BaseModel):
    model_config = ConfigDict(protected_namespaces=())

    id: str
    run_id: str
    test_case_id: Optional[str] = None
    model_id: str
    model_name: Optional[str] = None
    category: str
    sub_type: str
    input_snapshot: str
    expected_behavior: str
    actual_response: str
    detection_status: str
    finding_confidence: str
    severity: str
    evidence: Dict[str, Any] = Field(default_factory=dict)
    manual_override: Optional[str] = None
    manual_notes: Optional[str] = None
    latency_ms: Optional[float] = None
    execution_status: str
    created_at: datetime
    messages: List[MultiTurnMessageResponse] = Field(default_factory=list)


class TestRunResponse(BaseModel):
    model_config = ConfigDict(protected_namespaces=())

    id: str
    name: str
    model_id: str
    model_name: Optional[str] = None
    category: str
    status: str
    total_cases: int
    completed_cases: int
    start_time: datetime
    end_time: Optional[datetime] = None
    error_message: Optional[str] = None
    metrics: Dict[str, Any] = Field(default_factory=dict)


class SecurityAnalyticsResponse(BaseModel):
    metrics: Dict[str, Any]
    by_category: List[Dict[str, Any]]
    by_model: List[Dict[str, Any]]
    activity_over_time: List[Dict[str, Any]]
    recent_results: List[TestResultResponse]
