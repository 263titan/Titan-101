cmake_minimum_required(VERSION 3.18)
project(titanrippen VERSION 0.1.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)

# Source files
set(TITANRIPPEN_SOURCES
    src/rip_engine.cpp
    src/render_engine.cpp
    src/screening.cpp
    src/electrostatic_screening.cpp
    src/c_api.cpp
)

# Shared / Static Library
add_library(titanrippen SHARED ${TITANRIPPEN_SOURCES})

target_include_directories(titanrippen
    PUBLIC
        $<BUILD_INTERFACE:${CMAKE_CURRENT_SOURCE_DIR}/include>
        $<INSTALL_INTERFACE:include>
    PRIVATE
        ${CMAKE_CURRENT_SOURCE_DIR}/src
)

# Compiler definitions & export macro
target_compile_definitions(titanrippen PRIVATE TITANRIPPEN_EXPORTS)

if (MSVC)
    target_compile_options(titanrippen PRIVATE /W4 /WX /utf-8)
else()
    target_compile_options(titanrippen PRIVATE -Wall -Wextra -Werror -pedantic)
endif()

# Unit tests (test_rip_engine + screening). Built and registered for `ctest`
# so `nx test titanrippen` exercises the full screening suite.
enable_testing()
add_subdirectory(tests)
