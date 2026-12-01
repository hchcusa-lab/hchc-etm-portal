import {
  useGetPortalTraining,
  useUpdatePortalTrainingProgress,
  getGetPortalTrainingQueryKey,
} from "@workspace/api-client-react";
import {
  GraduationCap,
  Loader2,
  PlayCircle,
  CheckCircle2,
  RotateCcw,
  Clock,
  CalendarDays,
  MessageSquare,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { trackEvent } from "@/lib/analytics";
import { ProviderSummary } from "@/components/provider-summary";
import { CohortEnrollment } from "@/components/course-cohorts/cohort-enrollment";
import { OFFERINGS, OFFERING_ORDER } from "@/lib/course-cohorts";

function scrollToCohorts(slug: string) {
  trackEvent("class_scheduling_started", { class_slug: slug, category: OFFERINGS[slug]?.category ?? "unknown" });
  const target = document.getElementById("cohort-heading");
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  target?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  target?.focus({ preventScroll: true });
}

function LiveClassCatalog() {
  return (
    <section aria-labelledby="class-catalog-heading">
      <div className="mb-4">
        <h2 id="class-catalog-heading" className="text-xl font-display font-medium flex items-center gap-2">
          <CalendarDays className="w-5 h-5 text-primary" aria-hidden="true" />
          Live Classes and Consultations
        </h2>
        <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
          All four HCHC offerings are booked directly in this portal. Published dates, seats, and locations appear in
          Class Dates and Booking below. Dates are also announced on HCHCUSA.com and social media.
        </p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {OFFERING_ORDER.map((slug) => {
          const offering = OFFERINGS[slug];
          const consult = offering.kind === "consultation";
          return (
            <article
              key={slug}
              data-testid={`card-offering-${slug}`}
              className="bg-card border border-border rounded-xl p-6 shadow-sm flex flex-col h-full"
            >
              <div className="w-12 h-12 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0 mb-4">
                {consult ? <MessageSquare className="w-6 h-6" aria-hidden="true" /> : <CalendarDays className="w-6 h-6" aria-hidden="true" />}
              </div>
              <h3 className="font-medium text-lg mb-2">{offering.label}</h3>
              <p className="text-sm text-muted-foreground mb-4 flex-1">{offering.description}</p>
              <div className="flex items-center gap-2 text-xs text-muted-foreground flex-wrap mb-4">
                <span className="flex items-center gap-1.5 border border-border rounded px-2 py-1 bg-muted/50">
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  {offering.durationLabel}
                </span>
                <span className="uppercase tracking-wider font-medium px-1">{offering.category}</span>
                {consult && <span className="px-1">Private, one-on-one</span>}
              </div>
              <p className="text-sm text-muted-foreground mb-6">
                {consult
                  ? "Pick an open consultation time below. Each time seats one person and is not a course enrollment."
                  : offering.days === 1
                    ? "Enroll once in the portal to reserve your seat for the class."
                    : "Enroll once in the portal to reserve the same seat on every session."}
              </p>
              <div className="mt-auto border-t border-border pt-4">
                <a
                  href="#cohort-heading"
                  data-testid={`link-cohort-enrollment-${slug}`}
                  onClick={(e) => {
                    e.preventDefault();
                    scrollToCohorts(slug);
                  }}
                  className="flex w-full items-center justify-center rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  {consult ? "View consultation times" : "View class dates and enroll"}
                </a>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

export function Training() {
  const { data: courses, isLoading } = useGetPortalTraining();
  const updateProgress = useUpdatePortalTrainingProgress();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  if (isLoading) {
    return (
      <div className="p-8 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!courses) return (
    <div className="space-y-8">
      <h1 className="text-3xl font-display">Training</h1>
      <p role="alert">The portal training catalog is unavailable.</p>
      <ProviderSummary provider="current_lms" />
      <ProviderSummary provider="moodle" />
      <LiveClassCatalog />
      <CohortEnrollment />
    </div>
  );

  const handleUpdateStatus = (
    courseId: string,
    status: "not_started" | "in_progress" | "completed",
  ) => {
    updateProgress.mutate(
      { courseId, data: { status } },
      {
        onSuccess: () => {
          const course = courses.find((item) => item.id === courseId);
          trackEvent("training_progress_updated", {
            status,
            required: course?.required ?? false,
            category: course?.category ?? "unknown",
          });
          queryClient.invalidateQueries({
            queryKey: getGetPortalTrainingQueryKey(),
          });
          toast({
            title: "Course updated",
            description: "Training progress has been recorded.",
          });
        },
        onError: () => {
          toast({
            title: "Update failed",
            description:
              "Could not update training progress. Please try again.",
            variant: "destructive",
          });
        },
      },
    );
  };

  const requiredCourses = courses.filter((c) => c.required);
  const optionalCourses = courses.filter((c) => !c.required);

  const CourseCard = ({ course }: { course: (typeof courses)[0] }) => {
    const isCompleted = course.status === "completed";
    const isInProgress = course.status === "in_progress";
    const isNotStarted = course.status === "not_started";

    return (
      <div className="bg-card border border-border rounded-xl p-6 shadow-sm flex flex-col h-full">
        <div className="flex justify-between items-start mb-4">
          <div
            className={`w-12 h-12 rounded-lg flex items-center justify-center shrink-0 ${
              isCompleted
                ? "bg-secondary/20 text-secondary"
                : isInProgress
                  ? "bg-primary/10 text-primary"
                  : "bg-muted text-muted-foreground"
            }`}
          >
            <GraduationCap className="w-6 h-6" />
          </div>
          {course.required && (
            <span className="inline-flex items-center rounded-full bg-destructive/10 px-2.5 py-0.5 text-xs font-medium text-destructive">
              Required
            </span>
          )}
        </div>

        <h3 className="font-medium text-lg mb-2">{course.title}</h3>
        <p className="text-sm text-muted-foreground mb-6 flex-1">
          {course.description}
        </p>

        <div className="flex items-center gap-4 text-xs text-muted-foreground mb-6">
          <span className="flex items-center gap-1.5 border border-border rounded px-2 py-1 bg-muted/50">
            <Clock className="w-3.5 h-3.5" />
            {course.durationMinutes} min
          </span>
          <span className="uppercase tracking-wider font-medium">
            {course.category}
          </span>
        </div>

        <div className="mt-auto border-t border-border pt-4 flex items-center justify-between gap-3">
          {isNotStarted && (
            <Button
              className="w-full"
              onClick={() => handleUpdateStatus(course.id, "in_progress")}
              disabled={updateProgress.isPending}
            >
              <PlayCircle className="w-4 h-4 mr-2" /> Start Course
            </Button>
          )}

          {isInProgress && (
            <>
              <Button
                variant="outline"
                size="icon"
                title="Reset progress"
                onClick={() => handleUpdateStatus(course.id, "not_started")}
                disabled={updateProgress.isPending}
              >
                <RotateCcw className="w-4 h-4" />
              </Button>
              <Button
                className="flex-1 bg-secondary text-secondary-foreground hover:bg-secondary/90"
                onClick={() => handleUpdateStatus(course.id, "completed")}
                disabled={updateProgress.isPending}
              >
                <CheckCircle2 className="w-4 h-4 mr-2" /> Mark Complete
              </Button>
            </>
          )}

          {isCompleted && (
            <>
              <Button
                variant="outline"
                size="icon"
                title="Reset progress"
                onClick={() => handleUpdateStatus(course.id, "not_started")}
                disabled={updateProgress.isPending}
              >
                <RotateCcw className="w-4 h-4" />
              </Button>
              <div className="flex-1 flex items-center justify-center gap-2 text-sm font-medium text-secondary bg-secondary/10 rounded-md py-2 px-4">
                <CheckCircle2 className="w-4 h-4" /> Completed
                {course.completedAt && (
                  <span className="font-normal opacity-70 ml-1">
                    on {new Date(course.completedAt).toLocaleDateString()}
                  </span>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-5xl space-y-10 pb-12">
      <header>
        <h1 className="text-3xl font-display font-medium mb-2">
          Training & Certification
        </h1>
        <p className="text-muted-foreground text-lg">
          Manage your executive education and compliance modules.
        </p>
      </header>

      {requiredCourses.length > 0 && (
        <section>
          <h2 className="text-xl font-display font-medium mb-4 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-destructive block"></span>
            Required Modules
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {requiredCourses.map((course) => (
              <CourseCard key={course.id} course={course} />
            ))}
          </div>
        </section>
      )}

      <ProviderSummary provider="current_lms" />
      <ProviderSummary provider="moodle" />
      <LiveClassCatalog />
      <CohortEnrollment />

      {optionalCourses.length > 0 && (
        <section>
          <h2 className="text-xl font-display font-medium mb-4">
            Elective Catalog
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {optionalCourses.map((course) => (
              <CourseCard key={course.id} course={course} />
            ))}
          </div>
        </section>
      )}

      {courses.length === 0 && (
        <div className="bg-card border border-border rounded-xl p-12 text-center text-muted-foreground shadow-sm">
          <GraduationCap className="w-12 h-12 mx-auto mb-4 opacity-20" />
          <h3 className="text-lg font-medium text-foreground mb-1">
            No courses assigned
          </h3>
          <p>You have no pending or available training modules at this time.</p>
        </div>
      )}
    </div>
  );
}
