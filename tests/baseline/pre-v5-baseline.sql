--
-- PostgreSQL database dump
--


-- Dumped from database version 17.11 (Debian 17.11-0+deb13u1)
-- Dumped by pg_dump version 17.11 (Debian 17.11-0+deb13u1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: achievements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.achievements (
    id integer NOT NULL,
    student_id integer NOT NULL,
    title text NOT NULL,
    type text DEFAULT 'badge'::text NOT NULL,
    description text NOT NULL,
    points integer DEFAULT 0 NOT NULL,
    certificate_code text,
    earned_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: achievements_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.achievements_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: achievements_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.achievements_id_seq OWNED BY public.achievements.id;


--
-- Name: announcements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.announcements (
    id integer NOT NULL,
    title text NOT NULL,
    body text NOT NULL,
    audience text DEFAULT 'Everyone'::text NOT NULL,
    author_id integer,
    published_at timestamp with time zone DEFAULT now() NOT NULL,
    pinned boolean DEFAULT false NOT NULL
);


--
-- Name: announcements_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.announcements_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: announcements_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.announcements_id_seq OWNED BY public.announcements.id;


--
-- Name: aq_attendance; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.aq_attendance (
    id integer NOT NULL,
    halaqa_id integer,
    halaqa_name text NOT NULL,
    student_id integer NOT NULL,
    recorded_by integer,
    date text NOT NULL,
    status text DEFAULT 'present'::text NOT NULL,
    note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: aq_attendance_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.aq_attendance_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: aq_attendance_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.aq_attendance_id_seq OWNED BY public.aq_attendance.id;


--
-- Name: aq_enrollments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.aq_enrollments (
    id integer NOT NULL,
    halaqa_id integer,
    halaqa_name text NOT NULL,
    student_id integer NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    transferred_to_halaqa_id integer,
    transferred_to_name text,
    note text,
    enrolled_at timestamp with time zone DEFAULT now() NOT NULL,
    ended_at timestamp with time zone
);


--
-- Name: aq_enrollments_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.aq_enrollments_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: aq_enrollments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.aq_enrollments_id_seq OWNED BY public.aq_enrollments.id;


--
-- Name: aq_evaluations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.aq_evaluations (
    id integer NOT NULL,
    halaqa_id integer,
    halaqa_name text NOT NULL,
    student_id integer NOT NULL,
    teacher_id integer,
    passage text NOT NULL,
    score integer DEFAULT 85 NOT NULL,
    rating text DEFAULT 'good'::text NOT NULL,
    feedback text NOT NULL,
    date text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: aq_evaluations_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.aq_evaluations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: aq_evaluations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.aq_evaluations_id_seq OWNED BY public.aq_evaluations.id;


--
-- Name: aq_halaqa_teachers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.aq_halaqa_teachers (
    id integer NOT NULL,
    halaqa_id integer NOT NULL,
    teacher_id integer NOT NULL,
    assigned_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: aq_halaqa_teachers_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.aq_halaqa_teachers_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: aq_halaqa_teachers_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.aq_halaqa_teachers_id_seq OWNED BY public.aq_halaqa_teachers.id;


--
-- Name: aq_halaqas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.aq_halaqas (
    id integer NOT NULL,
    name text NOT NULL,
    schedule text DEFAULT ''::text NOT NULL,
    description text,
    delivery_mode text DEFAULT 'onsite'::text NOT NULL,
    meeting_url text,
    whiteboard_url text,
    status text DEFAULT 'active'::text NOT NULL,
    created_by integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: aq_halaqas_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.aq_halaqas_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: aq_halaqas_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.aq_halaqas_id_seq OWNED BY public.aq_halaqas.id;


--
-- Name: aq_progress; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.aq_progress (
    id integer NOT NULL,
    halaqa_id integer,
    halaqa_name text NOT NULL,
    student_id integer NOT NULL,
    teacher_id integer,
    type text DEFAULT 'hifz'::text NOT NULL,
    surah text NOT NULL,
    from_ayah integer DEFAULT 1 NOT NULL,
    to_ayah integer DEFAULT 1 NOT NULL,
    pages integer DEFAULT 0 NOT NULL,
    rating text DEFAULT 'good'::text NOT NULL,
    notes text,
    date text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: aq_progress_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.aq_progress_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: aq_progress_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.aq_progress_id_seq OWNED BY public.aq_progress.id;


--
-- Name: aq_school_expenses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.aq_school_expenses (
    id integer NOT NULL,
    category text NOT NULL,
    vendor text NOT NULL,
    amount integer NOT NULL,
    date text NOT NULL,
    notes text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: aq_school_expenses_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.aq_school_expenses_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: aq_school_expenses_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.aq_school_expenses_id_seq OWNED BY public.aq_school_expenses.id;


--
-- Name: aq_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.aq_sessions (
    token text NOT NULL,
    user_id integer NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: aq_studio_errors; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.aq_studio_errors (
    id integer NOT NULL,
    user_id integer,
    source text NOT NULL,
    code text NOT NULL,
    message text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: aq_studio_errors_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.aq_studio_errors_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: aq_studio_errors_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.aq_studio_errors_id_seq OWNED BY public.aq_studio_errors.id;


--
-- Name: aq_studio_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.aq_studio_settings (
    id integer DEFAULT 1 NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    recording_allowed boolean DEFAULT true NOT NULL,
    consent_required boolean DEFAULT true NOT NULL,
    retention_days integer DEFAULT 180 NOT NULL,
    approved_reciters jsonb DEFAULT '["ar.husary", "ar.minshawi", "ar.mahermuaiqly", "ar.abdulbasitmurattal"]'::jsonb NOT NULL,
    quran_lab_key text,
    privacy_notice text DEFAULT 'التسجيلات خاصة بالطالب ومعلم الحلقة وإدارة أهل القرآن، وتُحفظ وفق سياسة الاحتفاظ المعتمدة.'::text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: aq_studio_takes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.aq_studio_takes (
    id integer NOT NULL,
    student_id integer NOT NULL,
    halaqa_id integer,
    halaqa_name text,
    task_id integer,
    mode text DEFAULT 'reading'::text NOT NULL,
    surah_number integer NOT NULL,
    surah_name text NOT NULL,
    from_ayah integer DEFAULT 1 NOT NULL,
    to_ayah integer DEFAULT 1 NOT NULL,
    reciter_id text DEFAULT 'ar.husary'::text NOT NULL,
    audio_data text,
    duration_sec integer DEFAULT 0 NOT NULL,
    transcript text DEFAULT ''::text NOT NULL,
    engine_used text DEFAULT 'browser-speech'::text NOT NULL,
    consent_given boolean DEFAULT true NOT NULL,
    analysis jsonb,
    status text DEFAULT 'saved'::text NOT NULL,
    teacher_comment text,
    teacher_audio text,
    teacher_reviewed_by integer,
    teacher_overrides jsonb DEFAULT '{"confirmedIndices": [], "dismissedIndices": []}'::jsonb NOT NULL,
    expires_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: aq_studio_takes_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.aq_studio_takes_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: aq_studio_takes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.aq_studio_takes_id_seq OWNED BY public.aq_studio_takes.id;


--
-- Name: aq_tasks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.aq_tasks (
    id integer NOT NULL,
    halaqa_id integer,
    halaqa_name text NOT NULL,
    student_id integer NOT NULL,
    teacher_id integer,
    type text DEFAULT 'hifz'::text NOT NULL,
    title text NOT NULL,
    passage text NOT NULL,
    instructions text,
    due_date text,
    status text DEFAULT 'pending'::text NOT NULL,
    student_note text,
    completed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: aq_tasks_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.aq_tasks_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: aq_tasks_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.aq_tasks_id_seq OWNED BY public.aq_tasks.id;


--
-- Name: aq_tuition_payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.aq_tuition_payments (
    id integer NOT NULL,
    student_id integer NOT NULL,
    amount integer NOT NULL,
    due_date text NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    paid_at text,
    method text,
    receipt_no text NOT NULL,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: aq_tuition_payments_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.aq_tuition_payments_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: aq_tuition_payments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.aq_tuition_payments_id_seq OWNED BY public.aq_tuition_payments.id;


--
-- Name: aq_users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.aq_users (
    id integer NOT NULL,
    name text NOT NULL,
    email text NOT NULL,
    password_hash text NOT NULL,
    role text DEFAULT 'student'::text NOT NULL,
    phone text,
    notes text,
    can_manage_halaqas boolean DEFAULT false NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    language text DEFAULT 'ar'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: aq_users_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.aq_users_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: aq_users_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.aq_users_id_seq OWNED BY public.aq_users.id;


--
-- Name: aq_whiteboards; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.aq_whiteboards (
    halaqa_id integer NOT NULL,
    revision integer DEFAULT 0 NOT NULL,
    strokes jsonb DEFAULT '[]'::jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: assignments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.assignments (
    id integer NOT NULL,
    student_id integer,
    class_id integer,
    teacher_id integer,
    title text NOT NULL,
    type text DEFAULT 'Hifz'::text NOT NULL,
    surah_name text NOT NULL,
    from_ayah integer DEFAULT 1 NOT NULL,
    to_ayah integer DEFAULT 1 NOT NULL,
    due_date text NOT NULL,
    instructions text NOT NULL,
    status text DEFAULT 'assigned'::text NOT NULL,
    score integer,
    feedback text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: assignments_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.assignments_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: assignments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.assignments_id_seq OWNED BY public.assignments.id;


--
-- Name: attendance; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.attendance (
    id integer NOT NULL,
    student_id integer NOT NULL,
    class_id integer,
    date text NOT NULL,
    status text DEFAULT 'present'::text NOT NULL,
    notes text
);


--
-- Name: attendance_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.attendance_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: attendance_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.attendance_id_seq OWNED BY public.attendance.id;


--
-- Name: challenge_entries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.challenge_entries (
    id integer NOT NULL,
    challenge_id integer NOT NULL,
    student_id integer,
    class_id integer,
    participant_name text NOT NULL,
    progress integer DEFAULT 0 NOT NULL,
    note text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: challenge_entries_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.challenge_entries_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: challenge_entries_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.challenge_entries_id_seq OWNED BY public.challenge_entries.id;


--
-- Name: challenges; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.challenges (
    id integer NOT NULL,
    title text NOT NULL,
    description text NOT NULL,
    type text DEFAULT 'class'::text NOT NULL,
    start_date text NOT NULL,
    end_date text NOT NULL,
    target integer DEFAULT 7 NOT NULL,
    metric text DEFAULT 'consistent days'::text NOT NULL,
    reward_points integer DEFAULT 100 NOT NULL,
    status text DEFAULT 'active'::text NOT NULL
);


--
-- Name: challenges_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.challenges_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: challenges_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.challenges_id_seq OWNED BY public.challenges.id;


--
-- Name: classes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.classes (
    id integer NOT NULL,
    name text NOT NULL,
    level text NOT NULL,
    teacher_id integer,
    room text NOT NULL,
    schedule text NOT NULL,
    capacity integer DEFAULT 12 NOT NULL,
    color text DEFAULT '#1f6b4f'::text NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    default_reciter text,
    delivery_mode text DEFAULT 'onsite'::text NOT NULL,
    meeting_url text,
    whiteboard_url text
);


--
-- Name: classes_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.classes_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: classes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.classes_id_seq OWNED BY public.classes.id;


--
-- Name: daily_goals; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.daily_goals (
    id integer NOT NULL,
    student_id integer NOT NULL,
    date text NOT NULL,
    memorization_target integer DEFAULT 3 NOT NULL,
    revision_target integer DEFAULT 10 NOT NULL,
    memorized_completed integer DEFAULT 0 NOT NULL,
    revised_completed integer DEFAULT 0 NOT NULL
);


--
-- Name: daily_goals_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.daily_goals_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: daily_goals_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.daily_goals_id_seq OWNED BY public.daily_goals.id;


--
-- Name: evaluations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.evaluations (
    id integer NOT NULL,
    student_id integer NOT NULL,
    teacher_id integer,
    scheduled_for text NOT NULL,
    status text DEFAULT 'scheduled'::text NOT NULL,
    surah_name text NOT NULL,
    score integer,
    tajweed integer,
    fluency integer,
    mistakes text,
    comments text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: evaluations_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.evaluations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: evaluations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.evaluations_id_seq OWNED BY public.evaluations.id;


--
-- Name: events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.events (
    id integer NOT NULL,
    title text NOT NULL,
    type text DEFAULT 'School'::text NOT NULL,
    start_date text NOT NULL,
    end_date text,
    description text NOT NULL,
    location text DEFAULT 'Main campus'::text NOT NULL
);


--
-- Name: events_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.events_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: events_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.events_id_seq OWNED BY public.events.id;


--
-- Name: expenses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.expenses (
    id integer NOT NULL,
    category text NOT NULL,
    vendor text NOT NULL,
    amount integer NOT NULL,
    date text NOT NULL,
    notes text
);


--
-- Name: expenses_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.expenses_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: expenses_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.expenses_id_seq OWNED BY public.expenses.id;


--
-- Name: learning_plans; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.learning_plans (
    id integer NOT NULL,
    student_id integer NOT NULL,
    daily_new_ayahs integer DEFAULT 3 NOT NULL,
    daily_revision_ayahs integer DEFAULT 10 NOT NULL,
    sessions_per_week integer DEFAULT 5 NOT NULL,
    focus text DEFAULT 'Fluency and retention'::text NOT NULL,
    pace text DEFAULT 'Steady'::text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: learning_plans_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.learning_plans_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: learning_plans_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.learning_plans_id_seq OWNED BY public.learning_plans.id;


--
-- Name: memorizations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.memorizations (
    id integer NOT NULL,
    student_id integer NOT NULL,
    surah_number integer NOT NULL,
    surah_name text NOT NULL,
    from_ayah integer NOT NULL,
    to_ayah integer NOT NULL,
    page integer DEFAULT 1 NOT NULL,
    status text DEFAULT 'learning'::text NOT NULL,
    mastery integer DEFAULT 20 NOT NULL,
    difficulty integer DEFAULT 3 NOT NULL,
    lapses integer DEFAULT 0 NOT NULL,
    last_recited text,
    next_review text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: memorizations_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.memorizations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: memorizations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.memorizations_id_seq OWNED BY public.memorizations.id;


--
-- Name: notifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notifications (
    id integer NOT NULL,
    user_id integer,
    student_id integer,
    title text NOT NULL,
    body text NOT NULL,
    type text DEFAULT 'progress'::text NOT NULL,
    read boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: notifications_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.notifications_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: notifications_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.notifications_id_seq OWNED BY public.notifications.id;


--
-- Name: nourania_assignments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.nourania_assignments (
    id integer NOT NULL,
    student_id integer,
    class_id integer,
    lesson_id integer NOT NULL,
    game_type text,
    game_id integer,
    difficulty integer DEFAULT 1 NOT NULL,
    due_date text,
    note text,
    assigned_by integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: nourania_assignments_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.nourania_assignments_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: nourania_assignments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.nourania_assignments_id_seq OWNED BY public.nourania_assignments.id;


--
-- Name: nourania_audio; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.nourania_audio (
    id integer NOT NULL,
    item text NOT NULL,
    audio_data text NOT NULL,
    mime text DEFAULT 'audio/webm'::text NOT NULL,
    recorded_by integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: nourania_audio_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.nourania_audio_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: nourania_audio_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.nourania_audio_id_seq OWNED BY public.nourania_audio.id;


--
-- Name: nourania_competitions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.nourania_competitions (
    id integer NOT NULL,
    title text NOT NULL,
    mode text DEFAULT 'team'::text NOT NULL,
    lesson_ids jsonb DEFAULT '[]'::jsonb NOT NULL,
    class_id integer,
    status text DEFAULT 'closed'::text NOT NULL,
    teams jsonb DEFAULT '[]'::jsonb NOT NULL,
    start_date text,
    end_date text,
    created_by integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: nourania_competitions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.nourania_competitions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: nourania_competitions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.nourania_competitions_id_seq OWNED BY public.nourania_competitions.id;


--
-- Name: nourania_games; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.nourania_games (
    id integer NOT NULL,
    title text NOT NULL,
    description text,
    game_type text NOT NULL,
    lesson_ids jsonb DEFAULT '[]'::jsonb NOT NULL,
    items jsonb DEFAULT '[]'::jsonb NOT NULL,
    difficulty integer DEFAULT 1 NOT NULL,
    question_count integer DEFAULT 10 NOT NULL,
    objective text,
    source text DEFAULT 'manual'::text NOT NULL,
    status text DEFAULT 'draft'::text NOT NULL,
    shared boolean DEFAULT false NOT NULL,
    created_by integer,
    approved_by integer,
    approved_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: nourania_games_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.nourania_games_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: nourania_games_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.nourania_games_id_seq OWNED BY public.nourania_games.id;


--
-- Name: nourania_mastery; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.nourania_mastery (
    id integer NOT NULL,
    student_id integer NOT NULL,
    item text NOT NULL,
    skill text NOT NULL,
    lesson_id integer NOT NULL,
    correct integer DEFAULT 0 NOT NULL,
    wrong integer DEFAULT 0 NOT NULL,
    spoken_correct integer DEFAULT 0 NOT NULL,
    spoken_wrong integer DEFAULT 0 NOT NULL,
    last_seen timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: nourania_mastery_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.nourania_mastery_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: nourania_mastery_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.nourania_mastery_id_seq OWNED BY public.nourania_mastery.id;


--
-- Name: nourania_progress; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.nourania_progress (
    id integer NOT NULL,
    student_id integer NOT NULL,
    lesson_id integer NOT NULL,
    status text DEFAULT 'locked'::text NOT NULL,
    teacher_locked boolean DEFAULT false NOT NULL,
    best_score integer DEFAULT 0 NOT NULL,
    stars integer DEFAULT 0 NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    games_passed jsonb DEFAULT '[]'::jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: nourania_progress_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.nourania_progress_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: nourania_progress_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.nourania_progress_id_seq OWNED BY public.nourania_progress.id;


--
-- Name: nourania_results; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.nourania_results (
    id integer NOT NULL,
    student_id integer NOT NULL,
    lesson_id integer NOT NULL,
    game_type text NOT NULL,
    game_id integer,
    difficulty integer DEFAULT 1 NOT NULL,
    mode text DEFAULT 'solo'::text NOT NULL,
    correct integer DEFAULT 0 NOT NULL,
    total integer DEFAULT 0 NOT NULL,
    score integer DEFAULT 0 NOT NULL,
    xp integer DEFAULT 0 NOT NULL,
    duration_sec integer DEFAULT 0 NOT NULL,
    details jsonb DEFAULT '[]'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: nourania_results_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.nourania_results_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: nourania_results_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.nourania_results_id_seq OWNED BY public.nourania_results.id;


--
-- Name: nourania_reviews; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.nourania_reviews (
    id integer NOT NULL,
    lesson_id integer NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    hidden jsonb DEFAULT '[]'::jsonb NOT NULL,
    note text,
    reviewed_by integer,
    reviewed_at timestamp with time zone
);


--
-- Name: nourania_reviews_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.nourania_reviews_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: nourania_reviews_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.nourania_reviews_id_seq OWNED BY public.nourania_reviews.id;


--
-- Name: ot_studio_errors; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ot_studio_errors (
    id integer NOT NULL,
    user_id integer,
    source text NOT NULL,
    code text NOT NULL,
    message text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: ot_studio_errors_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.ot_studio_errors_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ot_studio_errors_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.ot_studio_errors_id_seq OWNED BY public.ot_studio_errors.id;


--
-- Name: ot_studio_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ot_studio_settings (
    id integer DEFAULT 1 NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    recording_allowed boolean DEFAULT true NOT NULL,
    consent_required boolean DEFAULT true NOT NULL,
    retention_days integer DEFAULT 90 NOT NULL,
    approved_reciters jsonb DEFAULT '["ar.husary", "ar.minshawi", "ar.mahermuaiqly", "ar.abdulbasitmurattal"]'::jsonb NOT NULL,
    quran_lab_key text,
    privacy_notice text DEFAULT 'Recordings are private to the student, parent, and assigned teacher. Parent/guardian consent is required before saving.'::text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: ot_studio_takes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ot_studio_takes (
    id integer NOT NULL,
    student_id integer NOT NULL,
    assignment_id integer,
    mode text DEFAULT 'reading'::text NOT NULL,
    surah_number integer NOT NULL,
    surah_name text NOT NULL,
    from_ayah integer DEFAULT 1 NOT NULL,
    to_ayah integer DEFAULT 1 NOT NULL,
    reciter_id text DEFAULT 'ar.husary'::text NOT NULL,
    audio_data text,
    duration_sec integer DEFAULT 0 NOT NULL,
    transcript text DEFAULT ''::text NOT NULL,
    engine_used text DEFAULT 'browser-speech'::text NOT NULL,
    consent_given boolean DEFAULT true NOT NULL,
    analysis jsonb,
    status text DEFAULT 'saved'::text NOT NULL,
    teacher_comment text,
    teacher_audio text,
    teacher_reviewed_by integer,
    teacher_overrides jsonb DEFAULT '{"confirmedIndices": [], "dismissedIndices": []}'::jsonb NOT NULL,
    expires_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: ot_studio_takes_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.ot_studio_takes_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ot_studio_takes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.ot_studio_takes_id_seq OWNED BY public.ot_studio_takes.id;


--
-- Name: otrojah_whiteboards; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.otrojah_whiteboards (
    class_id integer NOT NULL,
    revision integer DEFAULT 0 NOT NULL,
    strokes jsonb DEFAULT '[]'::jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: payment_reminders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_reminders (
    id integer NOT NULL,
    payment_id integer NOT NULL,
    stage text NOT NULL,
    channel text NOT NULL,
    recipient text,
    status text DEFAULT 'sending'::text NOT NULL,
    provider text,
    message text,
    error text,
    outcome text,
    note text,
    completed_by integer,
    completed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: payment_reminders_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.payment_reminders_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: payment_reminders_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.payment_reminders_id_seq OWNED BY public.payment_reminders.id;


--
-- Name: payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payments (
    id integer NOT NULL,
    student_id integer,
    amount integer NOT NULL,
    kind text DEFAULT 'Tuition'::text NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    method text,
    due_date text NOT NULL,
    session_start text,
    paid_at text,
    receipt_no text NOT NULL,
    notes text
);


--
-- Name: payments_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.payments_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: payments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.payments_id_seq OWNED BY public.payments.id;


--
-- Name: payroll_reminders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payroll_reminders (
    id integer NOT NULL,
    school text NOT NULL,
    payroll_id integer NOT NULL,
    active boolean DEFAULT true NOT NULL,
    first_notified_at timestamp with time zone DEFAULT now() NOT NULL,
    last_notified_at timestamp with time zone DEFAULT now() NOT NULL,
    count integer DEFAULT 1 NOT NULL
);


--
-- Name: payroll_reminders_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.payroll_reminders_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: payroll_reminders_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.payroll_reminders_id_seq OWNED BY public.payroll_reminders.id;


--
-- Name: qg_assignments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.qg_assignments (
    id integer NOT NULL,
    student_id integer,
    class_id integer,
    game_key text NOT NULL,
    custom_game_id integer,
    topic_slug text,
    difficulty integer DEFAULT 1 NOT NULL,
    mode text DEFAULT 'homework'::text NOT NULL,
    due_date text,
    note text,
    assigned_by integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: qg_assignments_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.qg_assignments_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: qg_assignments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.qg_assignments_id_seq OWNED BY public.qg_assignments.id;


--
-- Name: qg_custom_games; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.qg_custom_games (
    id integer NOT NULL,
    title text NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    template_id text DEFAULT 'quick-fire'::text NOT NULL,
    category text DEFAULT 'tajweed'::text NOT NULL,
    topic_slugs jsonb DEFAULT '[]'::jsonb NOT NULL,
    age_group text DEFAULT '9-12'::text NOT NULL,
    duration_min integer DEFAULT 10 NOT NULL,
    reward_xp integer DEFAULT 50 NOT NULL,
    difficulty integer DEFAULT 2 NOT NULL,
    max_participants integer DEFAULT 30 NOT NULL,
    team_mode boolean DEFAULT false NOT NULL,
    language text DEFAULT 'en'::text NOT NULL,
    instructions text DEFAULT ''::text NOT NULL,
    scoring_rules text DEFAULT ''::text NOT NULL,
    ai_prompt text,
    questions jsonb DEFAULT '[]'::jsonb NOT NULL,
    source text DEFAULT 'manual'::text NOT NULL,
    status text DEFAULT 'draft'::text NOT NULL,
    is_template boolean DEFAULT false NOT NULL,
    created_by integer,
    approved_by integer,
    approved_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: qg_custom_games_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.qg_custom_games_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: qg_custom_games_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.qg_custom_games_id_seq OWNED BY public.qg_custom_games.id;


--
-- Name: qg_live_rooms; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.qg_live_rooms (
    id integer NOT NULL,
    code text NOT NULL,
    title text NOT NULL,
    host_user_id integer,
    class_id integer,
    mode text DEFAULT 'live'::text NOT NULL,
    game_key text DEFAULT 'quick-fire'::text NOT NULL,
    custom_game_id integer,
    topic_slug text DEFAULT 'noon-sakinah'::text NOT NULL,
    status text DEFAULT 'lobby'::text NOT NULL,
    current_index integer DEFAULT 0 NOT NULL,
    questions jsonb DEFAULT '[]'::jsonb NOT NULL,
    teams jsonb DEFAULT '[]'::jsonb NOT NULL,
    participants jsonb DEFAULT '[]'::jsonb NOT NULL,
    deadline text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: qg_live_rooms_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.qg_live_rooms_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: qg_live_rooms_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.qg_live_rooms_id_seq OWNED BY public.qg_live_rooms.id;


--
-- Name: qg_player_profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.qg_player_profiles (
    id integer NOT NULL,
    student_id integer NOT NULL,
    avatar_id text DEFAULT 'lantern'::text NOT NULL,
    unlocked_avatars jsonb DEFAULT '["lantern", "compass"]'::jsonb NOT NULL,
    empire_resources jsonb DEFAULT '{"gems": 10, "gold": 60, "scrolls": 40}'::jsonb NOT NULL,
    empire_buildings jsonb DEFAULT '{"garden": 1, "library": 1}'::jsonb NOT NULL,
    empire_decorations jsonb DEFAULT '[]'::jsonb NOT NULL,
    adventure_stage integer DEFAULT 1 NOT NULL,
    adventure_stars jsonb DEFAULT '{}'::jsonb NOT NULL,
    flashcard_srs jsonb DEFAULT '{}'::jsonb NOT NULL,
    daily_challenge_date text,
    daily_challenge_count integer DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: qg_player_profiles_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.qg_player_profiles_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: qg_player_profiles_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.qg_player_profiles_id_seq OWNED BY public.qg_player_profiles.id;


--
-- Name: qg_questions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.qg_questions (
    id integer NOT NULL,
    topic_slug text NOT NULL,
    category text DEFAULT 'tajweed'::text NOT NULL,
    difficulty integer DEFAULT 1 NOT NULL,
    age_group text DEFAULT '6-18'::text NOT NULL,
    prompt_en text NOT NULL,
    prompt_fr text NOT NULL,
    prompt_ar text NOT NULL,
    quranic_text text,
    surah_ref text,
    global_ayah integer,
    options jsonb DEFAULT '[]'::jsonb NOT NULL,
    correct_index integer DEFAULT 0 NOT NULL,
    explanation_en text NOT NULL,
    explanation_fr text NOT NULL,
    explanation_ar text NOT NULL,
    meta jsonb DEFAULT '{}'::jsonb NOT NULL,
    verified boolean DEFAULT true NOT NULL,
    created_by integer,
    approved_by integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: qg_questions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.qg_questions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: qg_questions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.qg_questions_id_seq OWNED BY public.qg_questions.id;


--
-- Name: qg_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.qg_sessions (
    id integer NOT NULL,
    student_id integer NOT NULL,
    game_key text NOT NULL,
    custom_game_id integer,
    category text DEFAULT 'tajweed'::text NOT NULL,
    topic_slug text DEFAULT 'general'::text NOT NULL,
    difficulty integer DEFAULT 1 NOT NULL,
    questions_total integer DEFAULT 0 NOT NULL,
    correct_count integer DEFAULT 0 NOT NULL,
    accuracy integer DEFAULT 0 NOT NULL,
    avg_response_ms integer DEFAULT 0 NOT NULL,
    duration_sec integer DEFAULT 0 NOT NULL,
    score integer DEFAULT 0 NOT NULL,
    xp_earned integer DEFAULT 0 NOT NULL,
    weak_topics jsonb DEFAULT '[]'::jsonb NOT NULL,
    details jsonb DEFAULT '[]'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: qg_sessions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.qg_sessions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: qg_sessions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.qg_sessions_id_seq OWNED BY public.qg_sessions.id;


--
-- Name: qg_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.qg_settings (
    id integer DEFAULT 1 NOT NULL,
    xp_per_correct integer DEFAULT 10 NOT NULL,
    xp_completion_bonus integer DEFAULT 20 NOT NULL,
    xp_consistency_bonus integer DEFAULT 25 NOT NULL,
    xp_improvement_bonus integer DEFAULT 15 NOT NULL,
    daily_goal_games integer DEFAULT 3 NOT NULL,
    teacher_can_create boolean DEFAULT true NOT NULL,
    teacher_can_use_ai boolean DEFAULT true NOT NULL,
    teacher_can_publish boolean DEFAULT false NOT NULL,
    teacher_can_host_live boolean DEFAULT true NOT NULL,
    enabled_categories jsonb DEFAULT '["tajweed", "hifz", "morajaa", "letters", "knowledge", "classroom"]'::jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: qg_topic_mastery; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.qg_topic_mastery (
    id integer NOT NULL,
    student_id integer NOT NULL,
    topic_slug text NOT NULL,
    correct integer DEFAULT 0 NOT NULL,
    wrong integer DEFAULT 0 NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    last_practiced timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: qg_topic_mastery_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.qg_topic_mastery_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: qg_topic_mastery_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.qg_topic_mastery_id_seq OWNED BY public.qg_topic_mastery.id;


--
-- Name: qg_topics; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.qg_topics (
    id integer NOT NULL,
    slug text NOT NULL,
    category text DEFAULT 'tajweed'::text NOT NULL,
    title_en text NOT NULL,
    title_fr text NOT NULL,
    title_ar text NOT NULL,
    summary_en text NOT NULL,
    summary_fr text NOT NULL,
    summary_ar text NOT NULL,
    subtopics jsonb DEFAULT '[]'::jsonb NOT NULL,
    letters jsonb DEFAULT '[]'::jsonb NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: qg_topics_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.qg_topics_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: qg_topics_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.qg_topics_id_seq OWNED BY public.qg_topics.id;


--
-- Name: quran_surah_cache; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.quran_surah_cache (
    surah_number integer NOT NULL,
    name text NOT NULL,
    arabic_name text NOT NULL,
    meaning text NOT NULL,
    revelation text DEFAULT 'Meccan'::text NOT NULL,
    page integer DEFAULT 1 NOT NULL,
    first_global_ayah integer NOT NULL,
    verses jsonb NOT NULL,
    cached_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: recordings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.recordings (
    id integer NOT NULL,
    student_id integer NOT NULL,
    surah_name text NOT NULL,
    ayah integer NOT NULL,
    audio_data text,
    transcript text,
    analysis jsonb,
    duration integer DEFAULT 0 NOT NULL,
    teacher_feedback text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: recordings_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.recordings_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: recordings_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.recordings_id_seq OWNED BY public.recordings.id;


--
-- Name: revisions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.revisions (
    id integer NOT NULL,
    student_id integer NOT NULL,
    memorization_id integer,
    title text NOT NULL,
    scheduled_for text NOT NULL,
    completed_at timestamp with time zone,
    result text,
    error_count integer DEFAULT 0 NOT NULL,
    priority text DEFAULT 'normal'::text NOT NULL,
    source text DEFAULT 'smart'::text NOT NULL,
    notes text
);


--
-- Name: revisions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.revisions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: revisions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.revisions_id_seq OWNED BY public.revisions.id;


--
-- Name: school_audit_log; Type: TABLE; Schema: public; Owner: -
--



--
-- Name: school_audit_log_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--



--
-- Name: school_audit_log_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--



--
-- Name: school_other_income; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.school_other_income (
    id integer NOT NULL,
    school text NOT NULL,
    category text NOT NULL,
    source text NOT NULL,
    amount integer NOT NULL,
    date text NOT NULL,
    method text,
    reference text,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: school_other_income_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.school_other_income_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: school_other_income_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.school_other_income_id_seq OWNED BY public.school_other_income.id;


--
-- Name: sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sessions (
    token text NOT NULL,
    user_id integer NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: staff; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.staff (
    id integer NOT NULL,
    user_id integer,
    name text NOT NULL,
    email text NOT NULL,
    role text DEFAULT 'teacher'::text NOT NULL,
    job_title text DEFAULT 'Quran Teacher'::text NOT NULL,
    phone text,
    status text DEFAULT 'active'::text NOT NULL,
    hired_at text NOT NULL,
    salary integer DEFAULT 0 NOT NULL
);


--
-- Name: staff_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.staff_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: staff_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.staff_id_seq OWNED BY public.staff.id;


--
-- Name: students; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.students (
    id integer NOT NULL,
    user_id integer,
    parent_id integer,
    teacher_id integer,
    class_id integer,
    admission_no text NOT NULL,
    name text NOT NULL,
    age integer NOT NULL,
    gender text DEFAULT 'male'::text NOT NULL,
    level text DEFAULT 'Foundation'::text NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    memorized_pages integer DEFAULT 0 NOT NULL,
    points integer DEFAULT 0 NOT NULL,
    streak integer DEFAULT 0 NOT NULL,
    last_active text,
    joined_at text NOT NULL,
    preferred_reciter text,
    reciter_locked boolean DEFAULT false NOT NULL,
    last_listened_surah integer,
    last_listened_ayah integer
);


--
-- Name: students_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.students_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: students_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.students_id_seq OWNED BY public.students.id;


--
-- Name: teacher_attendance; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.teacher_attendance (
    id integer NOT NULL,
    school text NOT NULL,
    teacher_id integer NOT NULL,
    group_id integer NOT NULL,
    work_date text,
    duration_minutes integer,
    check_in timestamp with time zone DEFAULT now() NOT NULL,
    check_out timestamp with time zone,
    status text DEFAULT 'pending'::text NOT NULL,
    reviewed_by integer,
    reviewed_at timestamp with time zone,
    review_note text,
    CONSTRAINT teacher_attendance_duration_range CHECK (((duration_minutes IS NULL) OR ((duration_minutes >= 1) AND (duration_minutes <= 1440)))),
    CONSTRAINT teacher_attendance_status_valid CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text, 'cancelled'::text])))
);


--
-- Name: teacher_attendance_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.teacher_attendance_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: teacher_attendance_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.teacher_attendance_id_seq OWNED BY public.teacher_attendance.id;


--
-- Name: teacher_payroll; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.teacher_payroll (
    id integer NOT NULL,
    school text NOT NULL,
    otrojah_staff_id integer,
    aq_teacher_id integer,
    period text NOT NULL,
    amount integer NOT NULL,
    status text DEFAULT 'due'::text NOT NULL,
    paid_at text,
    method text,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: teacher_payroll_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.teacher_payroll_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: teacher_payroll_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.teacher_payroll_id_seq OWNED BY public.teacher_payroll.id;


--
-- Name: teacher_replacements; Type: TABLE; Schema: public; Owner: -
--



--
-- Name: teacher_replacements_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--



--
-- Name: teacher_replacements_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--



--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id integer NOT NULL,
    name text NOT NULL,
    email text NOT NULL,
    password_hash text NOT NULL,
    role text DEFAULT 'parent'::text NOT NULL,
    phone text,
    language text DEFAULT 'en'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: users_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.users_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: users_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.users_id_seq OWNED BY public.users.id;


--
-- Name: achievements id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.achievements ALTER COLUMN id SET DEFAULT nextval('public.achievements_id_seq'::regclass);


--
-- Name: announcements id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.announcements ALTER COLUMN id SET DEFAULT nextval('public.announcements_id_seq'::regclass);


--
-- Name: aq_attendance id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_attendance ALTER COLUMN id SET DEFAULT nextval('public.aq_attendance_id_seq'::regclass);


--
-- Name: aq_enrollments id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_enrollments ALTER COLUMN id SET DEFAULT nextval('public.aq_enrollments_id_seq'::regclass);


--
-- Name: aq_evaluations id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_evaluations ALTER COLUMN id SET DEFAULT nextval('public.aq_evaluations_id_seq'::regclass);


--
-- Name: aq_halaqa_teachers id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_halaqa_teachers ALTER COLUMN id SET DEFAULT nextval('public.aq_halaqa_teachers_id_seq'::regclass);


--
-- Name: aq_halaqas id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_halaqas ALTER COLUMN id SET DEFAULT nextval('public.aq_halaqas_id_seq'::regclass);


--
-- Name: aq_progress id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_progress ALTER COLUMN id SET DEFAULT nextval('public.aq_progress_id_seq'::regclass);


--
-- Name: aq_school_expenses id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_school_expenses ALTER COLUMN id SET DEFAULT nextval('public.aq_school_expenses_id_seq'::regclass);


--
-- Name: aq_studio_errors id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_studio_errors ALTER COLUMN id SET DEFAULT nextval('public.aq_studio_errors_id_seq'::regclass);


--
-- Name: aq_studio_takes id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_studio_takes ALTER COLUMN id SET DEFAULT nextval('public.aq_studio_takes_id_seq'::regclass);


--
-- Name: aq_tasks id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_tasks ALTER COLUMN id SET DEFAULT nextval('public.aq_tasks_id_seq'::regclass);


--
-- Name: aq_tuition_payments id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_tuition_payments ALTER COLUMN id SET DEFAULT nextval('public.aq_tuition_payments_id_seq'::regclass);


--
-- Name: aq_users id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_users ALTER COLUMN id SET DEFAULT nextval('public.aq_users_id_seq'::regclass);


--
-- Name: assignments id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.assignments ALTER COLUMN id SET DEFAULT nextval('public.assignments_id_seq'::regclass);


--
-- Name: attendance id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance ALTER COLUMN id SET DEFAULT nextval('public.attendance_id_seq'::regclass);


--
-- Name: challenge_entries id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.challenge_entries ALTER COLUMN id SET DEFAULT nextval('public.challenge_entries_id_seq'::regclass);


--
-- Name: challenges id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.challenges ALTER COLUMN id SET DEFAULT nextval('public.challenges_id_seq'::regclass);


--
-- Name: classes id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.classes ALTER COLUMN id SET DEFAULT nextval('public.classes_id_seq'::regclass);


--
-- Name: daily_goals id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.daily_goals ALTER COLUMN id SET DEFAULT nextval('public.daily_goals_id_seq'::regclass);


--
-- Name: evaluations id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evaluations ALTER COLUMN id SET DEFAULT nextval('public.evaluations_id_seq'::regclass);


--
-- Name: events id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.events ALTER COLUMN id SET DEFAULT nextval('public.events_id_seq'::regclass);


--
-- Name: expenses id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.expenses ALTER COLUMN id SET DEFAULT nextval('public.expenses_id_seq'::regclass);


--
-- Name: learning_plans id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.learning_plans ALTER COLUMN id SET DEFAULT nextval('public.learning_plans_id_seq'::regclass);


--
-- Name: memorizations id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memorizations ALTER COLUMN id SET DEFAULT nextval('public.memorizations_id_seq'::regclass);


--
-- Name: notifications id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications ALTER COLUMN id SET DEFAULT nextval('public.notifications_id_seq'::regclass);


--
-- Name: nourania_assignments id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nourania_assignments ALTER COLUMN id SET DEFAULT nextval('public.nourania_assignments_id_seq'::regclass);


--
-- Name: nourania_audio id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nourania_audio ALTER COLUMN id SET DEFAULT nextval('public.nourania_audio_id_seq'::regclass);


--
-- Name: nourania_competitions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nourania_competitions ALTER COLUMN id SET DEFAULT nextval('public.nourania_competitions_id_seq'::regclass);


--
-- Name: nourania_games id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nourania_games ALTER COLUMN id SET DEFAULT nextval('public.nourania_games_id_seq'::regclass);


--
-- Name: nourania_mastery id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nourania_mastery ALTER COLUMN id SET DEFAULT nextval('public.nourania_mastery_id_seq'::regclass);


--
-- Name: nourania_progress id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nourania_progress ALTER COLUMN id SET DEFAULT nextval('public.nourania_progress_id_seq'::regclass);


--
-- Name: nourania_results id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nourania_results ALTER COLUMN id SET DEFAULT nextval('public.nourania_results_id_seq'::regclass);


--
-- Name: nourania_reviews id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nourania_reviews ALTER COLUMN id SET DEFAULT nextval('public.nourania_reviews_id_seq'::regclass);


--
-- Name: ot_studio_errors id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ot_studio_errors ALTER COLUMN id SET DEFAULT nextval('public.ot_studio_errors_id_seq'::regclass);


--
-- Name: ot_studio_takes id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ot_studio_takes ALTER COLUMN id SET DEFAULT nextval('public.ot_studio_takes_id_seq'::regclass);


--
-- Name: payment_reminders id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_reminders ALTER COLUMN id SET DEFAULT nextval('public.payment_reminders_id_seq'::regclass);


--
-- Name: payments id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments ALTER COLUMN id SET DEFAULT nextval('public.payments_id_seq'::regclass);


--
-- Name: payroll_reminders id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_reminders ALTER COLUMN id SET DEFAULT nextval('public.payroll_reminders_id_seq'::regclass);


--
-- Name: qg_assignments id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qg_assignments ALTER COLUMN id SET DEFAULT nextval('public.qg_assignments_id_seq'::regclass);


--
-- Name: qg_custom_games id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qg_custom_games ALTER COLUMN id SET DEFAULT nextval('public.qg_custom_games_id_seq'::regclass);


--
-- Name: qg_live_rooms id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qg_live_rooms ALTER COLUMN id SET DEFAULT nextval('public.qg_live_rooms_id_seq'::regclass);


--
-- Name: qg_player_profiles id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qg_player_profiles ALTER COLUMN id SET DEFAULT nextval('public.qg_player_profiles_id_seq'::regclass);


--
-- Name: qg_questions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qg_questions ALTER COLUMN id SET DEFAULT nextval('public.qg_questions_id_seq'::regclass);


--
-- Name: qg_sessions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qg_sessions ALTER COLUMN id SET DEFAULT nextval('public.qg_sessions_id_seq'::regclass);


--
-- Name: qg_topic_mastery id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qg_topic_mastery ALTER COLUMN id SET DEFAULT nextval('public.qg_topic_mastery_id_seq'::regclass);


--
-- Name: qg_topics id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qg_topics ALTER COLUMN id SET DEFAULT nextval('public.qg_topics_id_seq'::regclass);


--
-- Name: recordings id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recordings ALTER COLUMN id SET DEFAULT nextval('public.recordings_id_seq'::regclass);


--
-- Name: revisions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.revisions ALTER COLUMN id SET DEFAULT nextval('public.revisions_id_seq'::regclass);


--
-- Name: school_audit_log id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.school_audit_log ALTER COLUMN id SET DEFAULT nextval('public.school_audit_log_id_seq'::regclass);


--
-- Name: school_other_income id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.school_other_income ALTER COLUMN id SET DEFAULT nextval('public.school_other_income_id_seq'::regclass);


--
-- Name: staff id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff ALTER COLUMN id SET DEFAULT nextval('public.staff_id_seq'::regclass);


--
-- Name: students id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.students ALTER COLUMN id SET DEFAULT nextval('public.students_id_seq'::regclass);


--
-- Name: teacher_attendance id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teacher_attendance ALTER COLUMN id SET DEFAULT nextval('public.teacher_attendance_id_seq'::regclass);


--
-- Name: teacher_payroll id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teacher_payroll ALTER COLUMN id SET DEFAULT nextval('public.teacher_payroll_id_seq'::regclass);


--
-- Name: teacher_replacements id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teacher_replacements ALTER COLUMN id SET DEFAULT nextval('public.teacher_replacements_id_seq'::regclass);


--
-- Name: users id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users ALTER COLUMN id SET DEFAULT nextval('public.users_id_seq'::regclass);


--
-- Name: achievements achievements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.achievements
    ADD CONSTRAINT achievements_pkey PRIMARY KEY (id);


--
-- Name: announcements announcements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.announcements
    ADD CONSTRAINT announcements_pkey PRIMARY KEY (id);


--
-- Name: aq_attendance aq_attendance_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_attendance
    ADD CONSTRAINT aq_attendance_pkey PRIMARY KEY (id);


--
-- Name: aq_enrollments aq_enrollments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_enrollments
    ADD CONSTRAINT aq_enrollments_pkey PRIMARY KEY (id);


--
-- Name: aq_evaluations aq_evaluations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_evaluations
    ADD CONSTRAINT aq_evaluations_pkey PRIMARY KEY (id);


--
-- Name: aq_halaqa_teachers aq_halaqa_teachers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_halaqa_teachers
    ADD CONSTRAINT aq_halaqa_teachers_pkey PRIMARY KEY (id);


--
-- Name: aq_halaqas aq_halaqas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_halaqas
    ADD CONSTRAINT aq_halaqas_pkey PRIMARY KEY (id);


--
-- Name: aq_progress aq_progress_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_progress
    ADD CONSTRAINT aq_progress_pkey PRIMARY KEY (id);


--
-- Name: aq_school_expenses aq_school_expenses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_school_expenses
    ADD CONSTRAINT aq_school_expenses_pkey PRIMARY KEY (id);


--
-- Name: aq_sessions aq_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_sessions
    ADD CONSTRAINT aq_sessions_pkey PRIMARY KEY (token);


--
-- Name: aq_studio_errors aq_studio_errors_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_studio_errors
    ADD CONSTRAINT aq_studio_errors_pkey PRIMARY KEY (id);


--
-- Name: aq_studio_settings aq_studio_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_studio_settings
    ADD CONSTRAINT aq_studio_settings_pkey PRIMARY KEY (id);


--
-- Name: aq_studio_takes aq_studio_takes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_studio_takes
    ADD CONSTRAINT aq_studio_takes_pkey PRIMARY KEY (id);


--
-- Name: aq_tasks aq_tasks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_tasks
    ADD CONSTRAINT aq_tasks_pkey PRIMARY KEY (id);


--
-- Name: aq_tuition_payments aq_tuition_payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_tuition_payments
    ADD CONSTRAINT aq_tuition_payments_pkey PRIMARY KEY (id);


--
-- Name: aq_tuition_payments aq_tuition_payments_receipt_no_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_tuition_payments
    ADD CONSTRAINT aq_tuition_payments_receipt_no_unique UNIQUE (receipt_no);


--
-- Name: aq_users aq_users_email_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_users
    ADD CONSTRAINT aq_users_email_unique UNIQUE (email);


--
-- Name: aq_users aq_users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_users
    ADD CONSTRAINT aq_users_pkey PRIMARY KEY (id);


--
-- Name: aq_whiteboards aq_whiteboards_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_whiteboards
    ADD CONSTRAINT aq_whiteboards_pkey PRIMARY KEY (halaqa_id);


--
-- Name: assignments assignments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.assignments
    ADD CONSTRAINT assignments_pkey PRIMARY KEY (id);


--
-- Name: attendance attendance_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance
    ADD CONSTRAINT attendance_pkey PRIMARY KEY (id);


--
-- Name: attendance attendance_student_date; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance
    ADD CONSTRAINT attendance_student_date UNIQUE (student_id, date);


--
-- Name: challenge_entries challenge_entries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.challenge_entries
    ADD CONSTRAINT challenge_entries_pkey PRIMARY KEY (id);


--
-- Name: challenge_entries challenge_participant; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.challenge_entries
    ADD CONSTRAINT challenge_participant UNIQUE (challenge_id, participant_name);


--
-- Name: challenges challenges_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.challenges
    ADD CONSTRAINT challenges_pkey PRIMARY KEY (id);


--
-- Name: classes classes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.classes
    ADD CONSTRAINT classes_pkey PRIMARY KEY (id);


--
-- Name: daily_goals daily_goal_student_date; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.daily_goals
    ADD CONSTRAINT daily_goal_student_date UNIQUE (student_id, date);


--
-- Name: daily_goals daily_goals_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.daily_goals
    ADD CONSTRAINT daily_goals_pkey PRIMARY KEY (id);


--
-- Name: evaluations evaluations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evaluations
    ADD CONSTRAINT evaluations_pkey PRIMARY KEY (id);


--
-- Name: events events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.events
    ADD CONSTRAINT events_pkey PRIMARY KEY (id);


--
-- Name: expenses expenses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.expenses
    ADD CONSTRAINT expenses_pkey PRIMARY KEY (id);


--
-- Name: learning_plans learning_plans_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.learning_plans
    ADD CONSTRAINT learning_plans_pkey PRIMARY KEY (id);


--
-- Name: learning_plans learning_plans_student_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.learning_plans
    ADD CONSTRAINT learning_plans_student_id_unique UNIQUE (student_id);


--
-- Name: memorizations memorizations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memorizations
    ADD CONSTRAINT memorizations_pkey PRIMARY KEY (id);


--
-- Name: notifications notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);


--
-- Name: nourania_assignments nourania_assignments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nourania_assignments
    ADD CONSTRAINT nourania_assignments_pkey PRIMARY KEY (id);


--
-- Name: nourania_audio nourania_audio_item_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nourania_audio
    ADD CONSTRAINT nourania_audio_item_unique UNIQUE (item);


--
-- Name: nourania_audio nourania_audio_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nourania_audio
    ADD CONSTRAINT nourania_audio_pkey PRIMARY KEY (id);


--
-- Name: nourania_competitions nourania_competitions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nourania_competitions
    ADD CONSTRAINT nourania_competitions_pkey PRIMARY KEY (id);


--
-- Name: nourania_games nourania_games_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nourania_games
    ADD CONSTRAINT nourania_games_pkey PRIMARY KEY (id);


--
-- Name: nourania_mastery nourania_mastery_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nourania_mastery
    ADD CONSTRAINT nourania_mastery_pkey PRIMARY KEY (id);


--
-- Name: nourania_progress nourania_progress_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nourania_progress
    ADD CONSTRAINT nourania_progress_pkey PRIMARY KEY (id);


--
-- Name: nourania_results nourania_results_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nourania_results
    ADD CONSTRAINT nourania_results_pkey PRIMARY KEY (id);


--
-- Name: nourania_reviews nourania_reviews_lesson_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nourania_reviews
    ADD CONSTRAINT nourania_reviews_lesson_id_unique UNIQUE (lesson_id);


--
-- Name: nourania_reviews nourania_reviews_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nourania_reviews
    ADD CONSTRAINT nourania_reviews_pkey PRIMARY KEY (id);


--
-- Name: ot_studio_errors ot_studio_errors_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ot_studio_errors
    ADD CONSTRAINT ot_studio_errors_pkey PRIMARY KEY (id);


--
-- Name: ot_studio_settings ot_studio_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ot_studio_settings
    ADD CONSTRAINT ot_studio_settings_pkey PRIMARY KEY (id);


--
-- Name: ot_studio_takes ot_studio_takes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ot_studio_takes
    ADD CONSTRAINT ot_studio_takes_pkey PRIMARY KEY (id);


--
-- Name: otrojah_whiteboards otrojah_whiteboards_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.otrojah_whiteboards
    ADD CONSTRAINT otrojah_whiteboards_pkey PRIMARY KEY (class_id);


--
-- Name: payment_reminders payment_reminders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_reminders
    ADD CONSTRAINT payment_reminders_pkey PRIMARY KEY (id);


--
-- Name: payments payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_pkey PRIMARY KEY (id);


--
-- Name: payments payments_receipt_no_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_receipt_no_unique UNIQUE (receipt_no);


--
-- Name: payroll_reminders payroll_reminders_payroll_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_reminders
    ADD CONSTRAINT payroll_reminders_payroll_id_unique UNIQUE (payroll_id);


--
-- Name: payroll_reminders payroll_reminders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_reminders
    ADD CONSTRAINT payroll_reminders_pkey PRIMARY KEY (id);


--
-- Name: qg_assignments qg_assignments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qg_assignments
    ADD CONSTRAINT qg_assignments_pkey PRIMARY KEY (id);


--
-- Name: qg_custom_games qg_custom_games_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qg_custom_games
    ADD CONSTRAINT qg_custom_games_pkey PRIMARY KEY (id);


--
-- Name: qg_live_rooms qg_live_rooms_code_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qg_live_rooms
    ADD CONSTRAINT qg_live_rooms_code_unique UNIQUE (code);


--
-- Name: qg_live_rooms qg_live_rooms_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qg_live_rooms
    ADD CONSTRAINT qg_live_rooms_pkey PRIMARY KEY (id);


--
-- Name: qg_player_profiles qg_player_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qg_player_profiles
    ADD CONSTRAINT qg_player_profiles_pkey PRIMARY KEY (id);


--
-- Name: qg_player_profiles qg_player_profiles_student_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qg_player_profiles
    ADD CONSTRAINT qg_player_profiles_student_id_unique UNIQUE (student_id);


--
-- Name: qg_questions qg_questions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qg_questions
    ADD CONSTRAINT qg_questions_pkey PRIMARY KEY (id);


--
-- Name: qg_sessions qg_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qg_sessions
    ADD CONSTRAINT qg_sessions_pkey PRIMARY KEY (id);


--
-- Name: qg_settings qg_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qg_settings
    ADD CONSTRAINT qg_settings_pkey PRIMARY KEY (id);


--
-- Name: qg_topic_mastery qg_topic_mastery_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qg_topic_mastery
    ADD CONSTRAINT qg_topic_mastery_pkey PRIMARY KEY (id);


--
-- Name: qg_topics qg_topics_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qg_topics
    ADD CONSTRAINT qg_topics_pkey PRIMARY KEY (id);


--
-- Name: qg_topics qg_topics_slug_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qg_topics
    ADD CONSTRAINT qg_topics_slug_unique UNIQUE (slug);


--
-- Name: quran_surah_cache quran_surah_cache_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quran_surah_cache
    ADD CONSTRAINT quran_surah_cache_pkey PRIMARY KEY (surah_number);


--
-- Name: recordings recordings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recordings
    ADD CONSTRAINT recordings_pkey PRIMARY KEY (id);


--
-- Name: revisions revisions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.revisions
    ADD CONSTRAINT revisions_pkey PRIMARY KEY (id);


--
-- Name: school_audit_log school_audit_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.school_audit_log
    ADD CONSTRAINT school_audit_log_pkey PRIMARY KEY (id);


--
-- Name: school_other_income school_other_income_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.school_other_income
    ADD CONSTRAINT school_other_income_pkey PRIMARY KEY (id);


--
-- Name: sessions sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_pkey PRIMARY KEY (token);


--
-- Name: staff staff_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff
    ADD CONSTRAINT staff_pkey PRIMARY KEY (id);


--
-- Name: students students_admission_no_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.students
    ADD CONSTRAINT students_admission_no_unique UNIQUE (admission_no);


--
-- Name: students students_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.students
    ADD CONSTRAINT students_pkey PRIMARY KEY (id);


--
-- Name: teacher_attendance teacher_attendance_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teacher_attendance
    ADD CONSTRAINT teacher_attendance_pkey PRIMARY KEY (id);


--
-- Name: teacher_payroll teacher_payroll_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teacher_payroll
    ADD CONSTRAINT teacher_payroll_pkey PRIMARY KEY (id);


--
-- Name: teacher_replacements teacher_replacements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teacher_replacements
    ADD CONSTRAINT teacher_replacements_pkey PRIMARY KEY (id);


--
-- Name: users users_email_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_unique UNIQUE (email);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: aq_attendance_halaqa_student_date_unique; Type: INDEX; Schema: public; Owner: -
--



--
-- Name: aq_halaqa_teacher_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX aq_halaqa_teacher_unique ON public.aq_halaqa_teachers USING btree (halaqa_id, teacher_id);


--
-- Name: nourania_mastery_student_item_skill; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX nourania_mastery_student_item_skill ON public.nourania_mastery USING btree (student_id, item, skill);


--
-- Name: nourania_progress_student_lesson; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX nourania_progress_student_lesson ON public.nourania_progress USING btree (student_id, lesson_id);


--
-- Name: payment_reminder_stage_channel; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX payment_reminder_stage_channel ON public.payment_reminders USING btree (payment_id, stage, channel);


--
-- Name: qg_topic_mastery_student_topic; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX qg_topic_mastery_student_topic ON public.qg_topic_mastery USING btree (student_id, topic_slug);


--
-- Name: school_audit_actor_idx; Type: INDEX; Schema: public; Owner: -
--



--
-- Name: school_audit_entity_idx; Type: INDEX; Schema: public; Owner: -
--



--
-- Name: school_audit_time_idx; Type: INDEX; Schema: public; Owner: -
--



--
-- Name: teacher_attendance_group_date_idx; Type: INDEX; Schema: public; Owner: -
--



--
-- Name: teacher_attendance_idempotency_unique; Type: INDEX; Schema: public; Owner: -
--



--
-- Name: teacher_attendance_lookup_idx; Type: INDEX; Schema: public; Owner: -
--



--
-- Name: teacher_attendance_status_idx; Type: INDEX; Schema: public; Owner: -
--



--
-- Name: teacher_replacement_active_unique; Type: INDEX; Schema: public; Owner: -
--



--
-- Name: teacher_replacement_group_idx; Type: INDEX; Schema: public; Owner: -
--



--
-- Name: teacher_replacement_lookup_idx; Type: INDEX; Schema: public; Owner: -
--



--
-- Name: achievements achievements_student_id_students_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.achievements
    ADD CONSTRAINT achievements_student_id_students_id_fk FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: announcements announcements_author_id_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.announcements
    ADD CONSTRAINT announcements_author_id_users_id_fk FOREIGN KEY (author_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: aq_attendance aq_attendance_halaqa_id_aq_halaqas_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_attendance
    ADD CONSTRAINT aq_attendance_halaqa_id_aq_halaqas_id_fk FOREIGN KEY (halaqa_id) REFERENCES public.aq_halaqas(id) ON DELETE SET NULL;


--
-- Name: aq_attendance aq_attendance_recorded_by_aq_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_attendance
    ADD CONSTRAINT aq_attendance_recorded_by_aq_users_id_fk FOREIGN KEY (recorded_by) REFERENCES public.aq_users(id) ON DELETE SET NULL;


--
-- Name: aq_attendance aq_attendance_student_id_aq_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_attendance
    ADD CONSTRAINT aq_attendance_student_id_aq_users_id_fk FOREIGN KEY (student_id) REFERENCES public.aq_users(id) ON DELETE CASCADE;


--
-- Name: aq_enrollments aq_enrollments_halaqa_id_aq_halaqas_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_enrollments
    ADD CONSTRAINT aq_enrollments_halaqa_id_aq_halaqas_id_fk FOREIGN KEY (halaqa_id) REFERENCES public.aq_halaqas(id) ON DELETE SET NULL;


--
-- Name: aq_enrollments aq_enrollments_student_id_aq_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_enrollments
    ADD CONSTRAINT aq_enrollments_student_id_aq_users_id_fk FOREIGN KEY (student_id) REFERENCES public.aq_users(id) ON DELETE CASCADE;


--
-- Name: aq_enrollments aq_enrollments_transferred_to_halaqa_id_aq_halaqas_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_enrollments
    ADD CONSTRAINT aq_enrollments_transferred_to_halaqa_id_aq_halaqas_id_fk FOREIGN KEY (transferred_to_halaqa_id) REFERENCES public.aq_halaqas(id) ON DELETE SET NULL;


--
-- Name: aq_evaluations aq_evaluations_halaqa_id_aq_halaqas_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_evaluations
    ADD CONSTRAINT aq_evaluations_halaqa_id_aq_halaqas_id_fk FOREIGN KEY (halaqa_id) REFERENCES public.aq_halaqas(id) ON DELETE SET NULL;


--
-- Name: aq_evaluations aq_evaluations_student_id_aq_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_evaluations
    ADD CONSTRAINT aq_evaluations_student_id_aq_users_id_fk FOREIGN KEY (student_id) REFERENCES public.aq_users(id) ON DELETE CASCADE;


--
-- Name: aq_evaluations aq_evaluations_teacher_id_aq_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_evaluations
    ADD CONSTRAINT aq_evaluations_teacher_id_aq_users_id_fk FOREIGN KEY (teacher_id) REFERENCES public.aq_users(id) ON DELETE SET NULL;


--
-- Name: aq_halaqa_teachers aq_halaqa_teachers_halaqa_id_aq_halaqas_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_halaqa_teachers
    ADD CONSTRAINT aq_halaqa_teachers_halaqa_id_aq_halaqas_id_fk FOREIGN KEY (halaqa_id) REFERENCES public.aq_halaqas(id) ON DELETE CASCADE;


--
-- Name: aq_halaqa_teachers aq_halaqa_teachers_teacher_id_aq_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_halaqa_teachers
    ADD CONSTRAINT aq_halaqa_teachers_teacher_id_aq_users_id_fk FOREIGN KEY (teacher_id) REFERENCES public.aq_users(id) ON DELETE CASCADE;


--
-- Name: aq_halaqas aq_halaqas_created_by_aq_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_halaqas
    ADD CONSTRAINT aq_halaqas_created_by_aq_users_id_fk FOREIGN KEY (created_by) REFERENCES public.aq_users(id) ON DELETE SET NULL;


--
-- Name: aq_progress aq_progress_halaqa_id_aq_halaqas_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_progress
    ADD CONSTRAINT aq_progress_halaqa_id_aq_halaqas_id_fk FOREIGN KEY (halaqa_id) REFERENCES public.aq_halaqas(id) ON DELETE SET NULL;


--
-- Name: aq_progress aq_progress_student_id_aq_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_progress
    ADD CONSTRAINT aq_progress_student_id_aq_users_id_fk FOREIGN KEY (student_id) REFERENCES public.aq_users(id) ON DELETE CASCADE;


--
-- Name: aq_progress aq_progress_teacher_id_aq_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_progress
    ADD CONSTRAINT aq_progress_teacher_id_aq_users_id_fk FOREIGN KEY (teacher_id) REFERENCES public.aq_users(id) ON DELETE SET NULL;


--
-- Name: aq_sessions aq_sessions_user_id_aq_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_sessions
    ADD CONSTRAINT aq_sessions_user_id_aq_users_id_fk FOREIGN KEY (user_id) REFERENCES public.aq_users(id) ON DELETE CASCADE;


--
-- Name: aq_studio_errors aq_studio_errors_user_id_aq_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_studio_errors
    ADD CONSTRAINT aq_studio_errors_user_id_aq_users_id_fk FOREIGN KEY (user_id) REFERENCES public.aq_users(id) ON DELETE SET NULL;


--
-- Name: aq_studio_takes aq_studio_takes_halaqa_id_aq_halaqas_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_studio_takes
    ADD CONSTRAINT aq_studio_takes_halaqa_id_aq_halaqas_id_fk FOREIGN KEY (halaqa_id) REFERENCES public.aq_halaqas(id) ON DELETE SET NULL;


--
-- Name: aq_studio_takes aq_studio_takes_student_id_aq_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_studio_takes
    ADD CONSTRAINT aq_studio_takes_student_id_aq_users_id_fk FOREIGN KEY (student_id) REFERENCES public.aq_users(id) ON DELETE CASCADE;


--
-- Name: aq_studio_takes aq_studio_takes_task_id_aq_tasks_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_studio_takes
    ADD CONSTRAINT aq_studio_takes_task_id_aq_tasks_id_fk FOREIGN KEY (task_id) REFERENCES public.aq_tasks(id) ON DELETE SET NULL;


--
-- Name: aq_studio_takes aq_studio_takes_teacher_reviewed_by_aq_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_studio_takes
    ADD CONSTRAINT aq_studio_takes_teacher_reviewed_by_aq_users_id_fk FOREIGN KEY (teacher_reviewed_by) REFERENCES public.aq_users(id) ON DELETE SET NULL;


--
-- Name: aq_tasks aq_tasks_halaqa_id_aq_halaqas_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_tasks
    ADD CONSTRAINT aq_tasks_halaqa_id_aq_halaqas_id_fk FOREIGN KEY (halaqa_id) REFERENCES public.aq_halaqas(id) ON DELETE SET NULL;


--
-- Name: aq_tasks aq_tasks_student_id_aq_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_tasks
    ADD CONSTRAINT aq_tasks_student_id_aq_users_id_fk FOREIGN KEY (student_id) REFERENCES public.aq_users(id) ON DELETE CASCADE;


--
-- Name: aq_tasks aq_tasks_teacher_id_aq_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_tasks
    ADD CONSTRAINT aq_tasks_teacher_id_aq_users_id_fk FOREIGN KEY (teacher_id) REFERENCES public.aq_users(id) ON DELETE SET NULL;


--
-- Name: aq_tuition_payments aq_tuition_payments_student_id_aq_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_tuition_payments
    ADD CONSTRAINT aq_tuition_payments_student_id_aq_users_id_fk FOREIGN KEY (student_id) REFERENCES public.aq_users(id) ON DELETE RESTRICT;


--
-- Name: aq_whiteboards aq_whiteboards_halaqa_id_aq_halaqas_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aq_whiteboards
    ADD CONSTRAINT aq_whiteboards_halaqa_id_aq_halaqas_id_fk FOREIGN KEY (halaqa_id) REFERENCES public.aq_halaqas(id) ON DELETE CASCADE;


--
-- Name: assignments assignments_class_id_classes_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.assignments
    ADD CONSTRAINT assignments_class_id_classes_id_fk FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE CASCADE;


--
-- Name: assignments assignments_student_id_students_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.assignments
    ADD CONSTRAINT assignments_student_id_students_id_fk FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: assignments assignments_teacher_id_staff_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.assignments
    ADD CONSTRAINT assignments_teacher_id_staff_id_fk FOREIGN KEY (teacher_id) REFERENCES public.staff(id) ON DELETE SET NULL;


--
-- Name: attendance attendance_class_id_classes_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance
    ADD CONSTRAINT attendance_class_id_classes_id_fk FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE CASCADE;


--
-- Name: attendance attendance_student_id_students_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance
    ADD CONSTRAINT attendance_student_id_students_id_fk FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: challenge_entries challenge_entries_challenge_id_challenges_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.challenge_entries
    ADD CONSTRAINT challenge_entries_challenge_id_challenges_id_fk FOREIGN KEY (challenge_id) REFERENCES public.challenges(id) ON DELETE CASCADE;


--
-- Name: challenge_entries challenge_entries_class_id_classes_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.challenge_entries
    ADD CONSTRAINT challenge_entries_class_id_classes_id_fk FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE CASCADE;


--
-- Name: challenge_entries challenge_entries_student_id_students_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.challenge_entries
    ADD CONSTRAINT challenge_entries_student_id_students_id_fk FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: classes classes_teacher_id_staff_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.classes
    ADD CONSTRAINT classes_teacher_id_staff_id_fk FOREIGN KEY (teacher_id) REFERENCES public.staff(id) ON DELETE SET NULL;


--
-- Name: daily_goals daily_goals_student_id_students_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.daily_goals
    ADD CONSTRAINT daily_goals_student_id_students_id_fk FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: evaluations evaluations_student_id_students_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evaluations
    ADD CONSTRAINT evaluations_student_id_students_id_fk FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: evaluations evaluations_teacher_id_staff_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evaluations
    ADD CONSTRAINT evaluations_teacher_id_staff_id_fk FOREIGN KEY (teacher_id) REFERENCES public.staff(id) ON DELETE SET NULL;


--
-- Name: learning_plans learning_plans_student_id_students_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.learning_plans
    ADD CONSTRAINT learning_plans_student_id_students_id_fk FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: memorizations memorizations_student_id_students_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memorizations
    ADD CONSTRAINT memorizations_student_id_students_id_fk FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: notifications notifications_student_id_students_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_student_id_students_id_fk FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: notifications notifications_user_id_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: nourania_assignments nourania_assignments_assigned_by_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nourania_assignments
    ADD CONSTRAINT nourania_assignments_assigned_by_users_id_fk FOREIGN KEY (assigned_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: nourania_assignments nourania_assignments_class_id_classes_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nourania_assignments
    ADD CONSTRAINT nourania_assignments_class_id_classes_id_fk FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE CASCADE;


--
-- Name: nourania_assignments nourania_assignments_game_id_nourania_games_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nourania_assignments
    ADD CONSTRAINT nourania_assignments_game_id_nourania_games_id_fk FOREIGN KEY (game_id) REFERENCES public.nourania_games(id) ON DELETE CASCADE;


--
-- Name: nourania_assignments nourania_assignments_student_id_students_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nourania_assignments
    ADD CONSTRAINT nourania_assignments_student_id_students_id_fk FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: nourania_audio nourania_audio_recorded_by_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nourania_audio
    ADD CONSTRAINT nourania_audio_recorded_by_users_id_fk FOREIGN KEY (recorded_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: nourania_competitions nourania_competitions_class_id_classes_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nourania_competitions
    ADD CONSTRAINT nourania_competitions_class_id_classes_id_fk FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE SET NULL;


--
-- Name: nourania_competitions nourania_competitions_created_by_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nourania_competitions
    ADD CONSTRAINT nourania_competitions_created_by_users_id_fk FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: nourania_games nourania_games_approved_by_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nourania_games
    ADD CONSTRAINT nourania_games_approved_by_users_id_fk FOREIGN KEY (approved_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: nourania_games nourania_games_created_by_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nourania_games
    ADD CONSTRAINT nourania_games_created_by_users_id_fk FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: nourania_mastery nourania_mastery_student_id_students_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nourania_mastery
    ADD CONSTRAINT nourania_mastery_student_id_students_id_fk FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: nourania_progress nourania_progress_student_id_students_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nourania_progress
    ADD CONSTRAINT nourania_progress_student_id_students_id_fk FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: nourania_results nourania_results_student_id_students_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nourania_results
    ADD CONSTRAINT nourania_results_student_id_students_id_fk FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: nourania_reviews nourania_reviews_reviewed_by_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nourania_reviews
    ADD CONSTRAINT nourania_reviews_reviewed_by_users_id_fk FOREIGN KEY (reviewed_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: ot_studio_errors ot_studio_errors_user_id_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ot_studio_errors
    ADD CONSTRAINT ot_studio_errors_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: ot_studio_takes ot_studio_takes_assignment_id_assignments_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ot_studio_takes
    ADD CONSTRAINT ot_studio_takes_assignment_id_assignments_id_fk FOREIGN KEY (assignment_id) REFERENCES public.assignments(id) ON DELETE SET NULL;


--
-- Name: ot_studio_takes ot_studio_takes_student_id_students_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ot_studio_takes
    ADD CONSTRAINT ot_studio_takes_student_id_students_id_fk FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: ot_studio_takes ot_studio_takes_teacher_reviewed_by_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ot_studio_takes
    ADD CONSTRAINT ot_studio_takes_teacher_reviewed_by_users_id_fk FOREIGN KEY (teacher_reviewed_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: otrojah_whiteboards otrojah_whiteboards_class_id_classes_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.otrojah_whiteboards
    ADD CONSTRAINT otrojah_whiteboards_class_id_classes_id_fk FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE CASCADE;


--
-- Name: payment_reminders payment_reminders_completed_by_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_reminders
    ADD CONSTRAINT payment_reminders_completed_by_users_id_fk FOREIGN KEY (completed_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: payment_reminders payment_reminders_payment_id_payments_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_reminders
    ADD CONSTRAINT payment_reminders_payment_id_payments_id_fk FOREIGN KEY (payment_id) REFERENCES public.payments(id) ON DELETE CASCADE;


--
-- Name: payments payments_student_id_students_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_student_id_students_id_fk FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE SET NULL;


--
-- Name: payroll_reminders payroll_reminders_payroll_id_teacher_payroll_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_reminders
    ADD CONSTRAINT payroll_reminders_payroll_id_teacher_payroll_id_fk FOREIGN KEY (payroll_id) REFERENCES public.teacher_payroll(id) ON DELETE CASCADE;


--
-- Name: qg_assignments qg_assignments_assigned_by_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qg_assignments
    ADD CONSTRAINT qg_assignments_assigned_by_users_id_fk FOREIGN KEY (assigned_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: qg_assignments qg_assignments_class_id_classes_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qg_assignments
    ADD CONSTRAINT qg_assignments_class_id_classes_id_fk FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE CASCADE;


--
-- Name: qg_assignments qg_assignments_custom_game_id_qg_custom_games_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qg_assignments
    ADD CONSTRAINT qg_assignments_custom_game_id_qg_custom_games_id_fk FOREIGN KEY (custom_game_id) REFERENCES public.qg_custom_games(id) ON DELETE CASCADE;


--
-- Name: qg_assignments qg_assignments_student_id_students_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qg_assignments
    ADD CONSTRAINT qg_assignments_student_id_students_id_fk FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: qg_custom_games qg_custom_games_approved_by_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qg_custom_games
    ADD CONSTRAINT qg_custom_games_approved_by_users_id_fk FOREIGN KEY (approved_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: qg_custom_games qg_custom_games_created_by_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qg_custom_games
    ADD CONSTRAINT qg_custom_games_created_by_users_id_fk FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: qg_live_rooms qg_live_rooms_class_id_classes_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qg_live_rooms
    ADD CONSTRAINT qg_live_rooms_class_id_classes_id_fk FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE SET NULL;


--
-- Name: qg_live_rooms qg_live_rooms_custom_game_id_qg_custom_games_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qg_live_rooms
    ADD CONSTRAINT qg_live_rooms_custom_game_id_qg_custom_games_id_fk FOREIGN KEY (custom_game_id) REFERENCES public.qg_custom_games(id) ON DELETE SET NULL;


--
-- Name: qg_live_rooms qg_live_rooms_host_user_id_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qg_live_rooms
    ADD CONSTRAINT qg_live_rooms_host_user_id_users_id_fk FOREIGN KEY (host_user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: qg_player_profiles qg_player_profiles_student_id_students_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qg_player_profiles
    ADD CONSTRAINT qg_player_profiles_student_id_students_id_fk FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: qg_questions qg_questions_approved_by_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qg_questions
    ADD CONSTRAINT qg_questions_approved_by_users_id_fk FOREIGN KEY (approved_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: qg_questions qg_questions_created_by_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qg_questions
    ADD CONSTRAINT qg_questions_created_by_users_id_fk FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: qg_sessions qg_sessions_custom_game_id_qg_custom_games_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qg_sessions
    ADD CONSTRAINT qg_sessions_custom_game_id_qg_custom_games_id_fk FOREIGN KEY (custom_game_id) REFERENCES public.qg_custom_games(id) ON DELETE SET NULL;


--
-- Name: qg_sessions qg_sessions_student_id_students_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qg_sessions
    ADD CONSTRAINT qg_sessions_student_id_students_id_fk FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: qg_topic_mastery qg_topic_mastery_student_id_students_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qg_topic_mastery
    ADD CONSTRAINT qg_topic_mastery_student_id_students_id_fk FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: recordings recordings_student_id_students_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recordings
    ADD CONSTRAINT recordings_student_id_students_id_fk FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: revisions revisions_memorization_id_memorizations_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.revisions
    ADD CONSTRAINT revisions_memorization_id_memorizations_id_fk FOREIGN KEY (memorization_id) REFERENCES public.memorizations(id) ON DELETE CASCADE;


--
-- Name: revisions revisions_student_id_students_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.revisions
    ADD CONSTRAINT revisions_student_id_students_id_fk FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: sessions sessions_user_id_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: staff staff_user_id_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff
    ADD CONSTRAINT staff_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: students students_class_id_classes_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.students
    ADD CONSTRAINT students_class_id_classes_id_fk FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE SET NULL;


--
-- Name: students students_parent_id_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.students
    ADD CONSTRAINT students_parent_id_users_id_fk FOREIGN KEY (parent_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: students students_teacher_id_staff_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.students
    ADD CONSTRAINT students_teacher_id_staff_id_fk FOREIGN KEY (teacher_id) REFERENCES public.staff(id) ON DELETE SET NULL;


--
-- Name: students students_user_id_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.students
    ADD CONSTRAINT students_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: teacher_payroll teacher_payroll_aq_teacher_id_aq_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teacher_payroll
    ADD CONSTRAINT teacher_payroll_aq_teacher_id_aq_users_id_fk FOREIGN KEY (aq_teacher_id) REFERENCES public.aq_users(id) ON DELETE RESTRICT;


--
-- Name: teacher_payroll teacher_payroll_otrojah_staff_id_staff_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teacher_payroll
    ADD CONSTRAINT teacher_payroll_otrojah_staff_id_staff_id_fk FOREIGN KEY (otrojah_staff_id) REFERENCES public.staff(id) ON DELETE RESTRICT;


--
-- PostgreSQL database dump complete
--


