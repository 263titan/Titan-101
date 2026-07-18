cmake_minimum_required(VERSION 3.25)
project(titanrippen VERSION 0.1.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_WINDOWS_EXPORT_ALL_SYMBOLS ON)

add_library(titanrippen SHARED
    src/rip_engine.cpp
)

target_include_directories(titanrippen PUBLIC include)

enable_testing()
add_subdirectory(tests)
