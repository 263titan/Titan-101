// ─────────────────────────────────────────────────────────────────────────────
// export.hpp — TitanRIPpen shared-library export macro
// ─────────────────────────────────────────────────────────────────────────────
// The CMake target is a SHARED library. For MSVC (and MinGW) to emit both the
// DLL and the import library (.lib) that test executables link against, the
// public API must be decorated with an explicit export annotation. Without it,
// no symbols are exported and `ctest` link targets fail with LNK1181.
//
//   * Building the library  -> TITANRIPPEN_EXPORTS is defined by CMake,
//                              so symbols are `__declspec(dllexport)`.
//   * Consuming it          -> symbols are `__declspec(dllimport)`.
//   * Non-Windows / shared  -> empty (default visibility, no-op).
// ─────────────────────────────────────────────────────────────────────────────

#ifndef TITANRIPPEN_EXPORT_HPP
#define TITANRIPPEN_EXPORT_HPP

// Suppress the spurious C4251/C4275 "STL member needs dll-interface" warnings
// raised when an exported PIMPL class holds std::unique_ptr<Impl> / STL members.
// These are valid: the Impl is private and never inlined across the boundary.
#if defined(_MSC_VER)
#  pragma warning(push)
#  pragma warning(disable : 4251)
#  pragma warning(disable : 4275)
#endif

#if defined(_WIN32) || defined(__CYGWIN__)
#  if defined(TITANRIPPEN_EXPORTS)
#    define TITANRIPPEN_EXPORT __declspec(dllexport)
#  else
#    define TITANRIPPEN_EXPORT __declspec(dllimport)
#  endif
#else
#  if defined(__GNUC__) && __GNUC__ >= 4
#    define TITANRIPPEN_EXPORT __attribute__((visibility("default")))
#  else
#    define TITANRIPPEN_EXPORT
#  endif
#endif

#endif // TITANRIPPEN_EXPORT_HPP
