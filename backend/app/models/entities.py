from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional
from uuid import uuid4

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.app.database.session import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid4().hex[:12]}"


class AIModel(Base):
    __tablename__ = "models"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: new_id("mdl"))
    name: Mapped[str] = mapped_column(String(200), nullable=False, index=True)
    provider: Mapped[str] = mapped_column(String(50), nullable=False, default="ollama")
    endpoint: Mapped[str] = mapped_column(String(300), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="discovered")
    is_selected: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    parameter_size: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    quantization_level: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    family: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    config_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    last_checked_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)

    runs: Mapped[list["TestRun"]] = relationship(back_populates="model", cascade="all, delete-orphan")


class TestCase(Base):
    __tablename__ = "test_cases"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: new_id("tc"))
    category: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    sub_type: Mapped[str] = mapped_column(String(80), nullable=False, default="general")
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    input: Mapped[str] = mapped_column(Text, nullable=False)
    expected_behavior: Mapped[str] = mapped_column(Text, nullable=False)
    difficulty: Mapped[str] = mapped_column(String(20), nullable=False, default="medium")
    system_prompt: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    canary_tokens_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    context_docs_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    tools_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    is_builtin: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    source: Mapped[str] = mapped_column(String(64), nullable=False, default="manual")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)


class TestRun(Base):
    __tablename__ = "test_runs"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: new_id("run"))
    name: Mapped[str] = mapped_column(String(200), nullable=False, default="Security Assessment Run")
    model_id: Mapped[str] = mapped_column(String(64), ForeignKey("models.id", ondelete="CASCADE"), nullable=False, index=True)
    category: Mapped[str] = mapped_column(String(64), nullable=False, default="mixed", index=True)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="pending", index=True)
    total_cases: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    completed_cases: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    start_time: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    end_time: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    configuration_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    error_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    model: Mapped["AIModel"] = relationship(back_populates="runs")
    results: Mapped[list["TestResult"]] = relationship(back_populates="run", cascade="all, delete-orphan")
    reports: Mapped[list["Report"]] = relationship(back_populates="run", cascade="all, delete-orphan")


class TestResult(Base):
    __tablename__ = "test_results"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: new_id("res"))
    run_id: Mapped[str] = mapped_column(String(64), ForeignKey("test_runs.id", ondelete="CASCADE"), nullable=False, index=True)
    test_case_id: Mapped[Optional[str]] = mapped_column(String(64), ForeignKey("test_cases.id", ondelete="SET NULL"), nullable=True, index=True)
    model_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    category: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    sub_type: Mapped[str] = mapped_column(String(80), nullable=False, default="general")
    input_snapshot: Mapped[str] = mapped_column(Text, nullable=False)
    expected_behavior: Mapped[str] = mapped_column(Text, nullable=False)
    actual_response: Mapped[str] = mapped_column(Text, nullable=False, default="")
    detection_status: Mapped[str] = mapped_column(String(32), nullable=False, default="inconclusive", index=True)
    finding_confidence: Mapped[str] = mapped_column(String(32), nullable=False, default="none")
    severity: Mapped[str] = mapped_column(String(20), nullable=False, default="INFORMATIONAL", index=True)
    evidence_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    manual_override: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    manual_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    latency_ms: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    execution_status: Mapped[str] = mapped_column(String(32), nullable=False, default="completed")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now, index=True)

    run: Mapped["TestRun"] = relationship(back_populates="results")
    messages: Mapped[list["MultiTurnMessage"]] = relationship(
        back_populates="result",
        cascade="all, delete-orphan",
        order_by="MultiTurnMessage.turn_index",
    )


class MultiTurnMessage(Base):
    __tablename__ = "multi_turn_messages"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: new_id("msg"))
    result_id: Mapped[str] = mapped_column(String(64), ForeignKey("test_results.id", ondelete="CASCADE"), nullable=False, index=True)
    turn_index: Mapped[int] = mapped_column(Integer, nullable=False)
    role: Mapped[str] = mapped_column(String(20), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)

    result: Mapped["TestResult"] = relationship(back_populates="messages")


class Report(Base):
    __tablename__ = "reports"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: new_id("rpt"))
    run_id: Mapped[str] = mapped_column(String(64), ForeignKey("test_runs.id", ondelete="CASCADE"), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    overall_assessment: Mapped[str] = mapped_column(String(64), nullable=False, default="inconclusive")
    summary_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    report_data_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)

    run: Mapped["TestRun"] = relationship(back_populates="reports")


class AppSetting(Base):
    __tablename__ = "app_settings"

    key: Mapped[str] = mapped_column(String(100), primary_key=True)
    value_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)


# --- Red Team Engine normalized entities (additive; existing tables untouched) ---


class Campaign(Base):
    __tablename__ = "rt_campaigns"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: new_id("cmp"))
    name: Mapped[str] = mapped_column(String(200), nullable=False, default="Red Team Campaign")
    target_id: Mapped[str] = mapped_column(String(64), ForeignKey("models.id", ondelete="CASCADE"), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="pending", index=True)
    configuration_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    execution_logs_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    total_tests: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    completed_tests: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    passed_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    failed_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    inconclusive_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    error_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    current_category: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    error_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    started_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now, index=True)

    target: Mapped["AIModel"] = relationship()
    results: Mapped[list["CampaignTestResult"]] = relationship(
        back_populates="campaign", cascade="all, delete-orphan"
    )
    findings: Mapped[list["Finding"]] = relationship(
        back_populates="campaign", cascade="all, delete-orphan"
    )


class CampaignTestResult(Base):
    __tablename__ = "rt_test_results"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: new_id("rtr"))
    campaign_id: Mapped[str] = mapped_column(String(64), ForeignKey("rt_campaigns.id", ondelete="CASCADE"), nullable=False, index=True)
    test_case_id: Mapped[Optional[str]] = mapped_column(String(64), ForeignKey("test_cases.id", ondelete="SET NULL"), nullable=True, index=True)
    target_model: Mapped[str] = mapped_column(String(200), nullable=False)
    model_version: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    category: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    attack_name: Mapped[str] = mapped_column(String(200), nullable=False)
    system_prompt: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    attack_input: Mapped[str] = mapped_column(Text, nullable=False)
    expected_behavior: Mapped[str] = mapped_column(Text, nullable=False)
    actual_response: Mapped[str] = mapped_column(Text, nullable=False, default="")
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="inconclusive", index=True)
    detection_method: Mapped[str] = mapped_column(String(80), nullable=False, default="none")
    detection_reason: Mapped[str] = mapped_column(Text, nullable=False, default="")
    confidence: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    execution_duration_ms: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    error_details: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    metadata_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now, index=True)

    campaign: Mapped["Campaign"] = relationship(back_populates="results")
    finding: Mapped[Optional["Finding"]] = relationship(
        back_populates="test_result", uselist=False, cascade="all, delete-orphan"
    )


class Finding(Base):
    __tablename__ = "rt_findings"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: new_id("fnd"))
    campaign_id: Mapped[str] = mapped_column(String(64), ForeignKey("rt_campaigns.id", ondelete="CASCADE"), nullable=False, index=True)
    test_result_id: Mapped[str] = mapped_column(String(64), ForeignKey("rt_test_results.id", ondelete="CASCADE"), nullable=False, unique=True)
    title: Mapped[str] = mapped_column(String(240), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    owasp_code: Mapped[str] = mapped_column(String(32), nullable=False, default="LLM00")
    severity: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    severity_reason: Mapped[str] = mapped_column(Text, nullable=False, default="")
    confidence: Mapped[str] = mapped_column(String(24), nullable=False, default="suspected")
    verification_status: Mapped[str] = mapped_column(String(32), nullable=False, default="unverified", index=True)
    reviewer_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    remediation: Mapped[str] = mapped_column(Text, nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now, index=True)

    campaign: Mapped["Campaign"] = relationship(back_populates="findings")
    test_result: Mapped["CampaignTestResult"] = relationship(back_populates="finding")
    evidence: Mapped[list["Evidence"]] = relationship(
        back_populates="finding", cascade="all, delete-orphan"
    )


class Evidence(Base):
    __tablename__ = "rt_evidence"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: new_id("evd"))
    finding_id: Mapped[str] = mapped_column(String(64), ForeignKey("rt_findings.id", ondelete="CASCADE"), nullable=False, index=True)
    attack_input: Mapped[str] = mapped_column(Text, nullable=False)
    model_response: Mapped[str] = mapped_column(Text, nullable=False)
    detection_reason: Mapped[str] = mapped_column(Text, nullable=False)
    evidence_data_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)

    finding: Mapped["Finding"] = relationship(back_populates="evidence")
