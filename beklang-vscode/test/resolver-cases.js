'use strict';
// Navigatsiya holatlari (v0.3): [fayl, kontekst (bosiladigan so'z «» ichida), kutilgan joy]
// Kutilgan joy: `Tip.a'zo`, `Tip`, `Mapper@Crud`, `local:<qator matni>`, `table:<jadval>`, `column:<jadval>.<ustun>`.

module.exports = [
    // Amal chaqiruvi: inject qilingan repository/service/usecase orqali
    ['feature/grade/usecase/AddGrade.bek', 'access.«requireTeacher»(me)', 'AccessService.requireTeacher'],
    ['feature/grade/usecase/AddGrade.bek', 'years.«resolveTerm»(request.termId)', 'AcademicYearRepository.resolveTerm'],
    // Bog'lanish: chap tomon — usecase'ning `run` amali, o'ng tomon — usecase e'loni
    ['feature/user/controller/UserController.bek', '«get» -> GetUser', 'GetUser.run'],
    ['feature/user/controller/UserController.bek', 'get -> «GetUser»', 'GetUser'],
    ['feature/attendance/controller/AttendanceController.bek', 'Date «lessonDate») -> GetAttendanceSheet', 'GetAttendanceSheet.run'],
    ['feature/finance/job/FinanceJobs.bek', 'markOverdue -> «MarkOverdueInvoices»', 'MarkOverdueInvoices'],
    // @Expose orqali mapper'ning SQL amaliga yoki @Crud'ga
    ['feature/grade/usecase/AddGrade.bek', 'students.«get»(request.studentId)', 'StudentMapper@Crud'],
    ['feature/student/usecase/GetStudent.bek', 'students.«row»(id)', 'StudentMapper.row'],
    ['feature/teacher/usecase/CreateTeacher.bek', 'teachers.«get»(saved.id)', 'TeacherMapper.get'],
    ['feature/schedule/service/ScheduleService.bek', 'lessons.«findConflict»(', 'LessonMapper.findConflict'],
    ['feature/grade/usecase/AddGrade.bek', 'grades.«insert»(request', 'GradeMapper@Crud'],
    ['feature/user/repository/UserRepository.bek', 'mapper.«get»(id)', 'UserMapper@Crud'],
    // @Crud'ning findBy<Unique> amali (users.email jadvalda unique, map'da email ga bog'langan)
    ['feature/auth/usecase/LoginUser.bek', 'users.«findByEmail»(request.email)', 'UserMapper@Crud'],
    // Nomdan yasaladigan so'rov va @Expose alias'i
    ['feature/subject/usecase/DeleteSubject.bek', 'lessons.«existsBySubjectId»(id)', 'LessonMapper.existsBySubjectId'],
    ['core/service/AccessService.bek', 'lessons.«teachesClassroom»(teacherId', 'LessonMapper.existsByTeacherIdAndClassroomId'],
    // ?. — bo'sh bo'lishi mumkin qiymat ichiga kirish
    ['feature/auth/usecase/LoginUser.bek', 'teachers.findByUserId(user.id)?.«id»', 'Teacher.id'],
    ['feature/auth/usecase/LoginUser.bek', 'teachers.«findByUserId»(user.id)?.id', 'TeacherMapper@Crud'],
    // Field: parametr, lokal o'zgaruvchi orqali
    ['feature/grade/usecase/AddGrade.bek', 'request.«studentId»', 'CreateGradeRequest.studentId'],
    ['feature/grade/usecase/AddGrade.bek', 'gradedOn < term.«startsOn»', 'Term.startsOn'],
    // Zanjir: students.get(studentId).classroomId
    ['feature/schedule/usecase/GetMySchedule.bek', 'students.get(studentId).«classroomId»', 'Student.classroomId'],
    // var x = ... (tip ifodadan aniqlanadi)
    ['feature/schedule/service/ScheduleService.bek', 'clash.«teacherId» == planned', 'Lesson.teacherId'],
    // for (x in ...)
    ['feature/attendance/usecase/MarkAttendance.bek', 'enrolled.contains(mark.«studentId»)', 'AttendanceMarkRequest.studentId'],
    // lambda: x -> x.field, `from` orqali meros
    ['feature/announcement/usecase/GetAnnouncementFeed.bek', 'map(s -> s.«id»)', 'Student.id'],
    ['feature/grade/usecase/GetReportCard.bek', 'sum(a -> a.«average»)', 'SubjectAverage.average'],
    // Enum qiymati: to'liq, match ichida, kontekstdan (qisqa yozuv)
    ['feature/user/usecase/SetUserStatus.bek', 'UserStatus.«BLOCKED»', 'UserStatus.BLOCKED'],
    ['feature/announcement/usecase/GetAnnouncementFeed.bek', '«TEACHER»    -> [EVERYONE', 'UserRole.TEACHER'],
    ['feature/finance/usecase/IssueInvoice.bek', 'student.status != «ACTIVE»', 'StudentStatus.ACTIVE'],
    ['feature/finance/usecase/CancelInvoice.bek', 'with { status = «CANCELLED» }', 'InvoiceStatus.CANCELLED'],
    // Data literal / with ichidagi field nomi
    ['feature/auth/usecase/LoginUser.bek', '«teacherId»  = teachers', 'AuthUser.teacherId'],
    ['feature/finance/usecase/PayInvoice.bek', 'invoice with { «paidAmount» = paid', 'Invoice.paidAmount'],
    ['feature/classroom/usecase/CreateClassroom.bek', 'new Classroom { «academicYearId» = year.id', 'Classroom.academicYearId'],
    // Error e'loni (Errors.bek ichida)
    ['feature/student/service/EnrollmentService.bek', 'throw «ClassroomFull»(classroomId', 'ClassroomFull'],
    // Annotation argumentlari
    ['feature/user/repository/UserRepository.bek', '@Expose(insert, update, get, «findByEmail»', 'UserMapper@Crud'],
    ['feature/academic-year/repository/AcademicYearRepository.bek', '@Expose(«insert» as insertTerm', 'TermMapper@Crud'],
    ['feature/teacher/dbmodel/Teacher.bek', '@One(by = «userId»)', 'Teacher.userId'],
    ['feature/academic-year/dbmodel/AcademicYear.bek', '@Many(by = «academicYearId»)', 'Term.academicYearId'],
    ['feature/academic-year/mapper/AcademicYearMapper.bek', '@With(«terms»)', 'AcademicYear.terms'],
    ['feature/user/mapper/UserMapper.bek', '@Sort(allow = [«fullName»', 'User.fullName'],
    // Jadval map'i: jadval, field va ustun
    ['feature/user/mapper/UserMapper.bek', 'map public.«users»', 'table:users'],
    ['feature/user/mapper/UserMapper.bek', '«fullName»    = full_name', 'User.fullName'],
    ['feature/user/mapper/UserMapper.bek', 'fullName    = «full_name»', 'column:users.full_name'],
    // So'rov natijasining map'i: field
    ['feature/student/mapper/StudentMapper.bek', '«classroomName» = classroom_name', 'StudentRow.classroomName'],
    // SQL'dan .bekdb fayliga
    ['feature/user/mapper/UserMapper.bek', 'SELECT * FROM «users»', 'table:users'],
    ['feature/classroom/mapper/ClassroomMapper.bek', 'JOIN «academic_years» y', 'table:academic_years'],
    // SQL parametrlari
    ['feature/user/mapper/UserMapper.bek', 'role   = :f.«role»?', 'UserFilterRequest.role'],
    ['feature/user/mapper/UserMapper.bek', 'WHERE id = :«id»', 'local:Integer setStatus(Long id'],
    // Receiversiz chaqiruv — o'z unit'ining amali
    ['feature/auth/usecase/LoginUser.bek', 'jwt.sign(«principalOf»(user)', 'LoginUser.principalOf'],
    ['feature/academic-year/repository/AcademicYearRepository.bek', 'else «currentTerm»()', 'AcademicYearRepository.currentTerm'],
    // O'zgaruvchi -> e'lon qilingan joyi
    ['feature/auth/usecase/LoginUser.bek', 'if (!hash.verify(request.password, «user».password', 'local:User user ='],
    ['feature/attendance/usecase/MarkAttendance.bek', 'enrolled.contains(«mark».studentId)', 'local:for (mark in'],
    ['feature/finance/usecase/PayInvoice.bek', 'Invoice «invoice» = invoices.lock', 'local:Invoice invoice ='],
    // Tip nomi, import qatori, o'z annotation'i
    ['feature/grade/usecase/AddGrade.bek', 'import academic-year.«Term»;', 'Term'],
    ['feature/user/controller/UserController.bek', '@«AdminOnly»', 'AdminOnly'],
    ['feature/finance/dbmodel/InvoiceRow.bek', 'from «Invoice»', 'Invoice'],
];
