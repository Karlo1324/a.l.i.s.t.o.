# Lab 10

## Task

Part 1 – Prepare the testing environment
Task 1.1 – Prepare the integrated application

Ensure that the relevant components of your Final Project are functional before conducting performance tests.

If the entire application is not yet completed, you may initially test a functional integrated workflow. However, final testing evidence must represent the application version being evaluated for the Final Project.

Task 1.2 – Document the testing environment (Table Style)

Complete the following information.

Environment information
	

Group response

Application name
	 

Application version / Git commit
	 

Operating system
	 

Processor
	 

RAM
	 

Web server
	 

Programming language and runtime
	 

Application framework
	 

Database management system
	 

Database record count / dataset size
	 

Testing tool and version
	 

Testing environment URL
	 

External dependency configuration
	 

Load generator location
	 

Date and time of testing
	 
Important considerations

Testing results may differ depending on hardware specifications, software configuration, dataset size, network conditions, and external service behavior.

If the application server and performance testing tool operate on the same computer, document this limitation because both consume system resources.


 -----------------------------------------------------------------

 art 2 – Select a performance testing tool
 
 Based on your earlier exploration activity, select an appropriate performance testing tool.
 
 Grafana k6
 
 Recommended for script-based, reproducible API performance testing, virtual users, workload configuration, checks and thresholds.
 
 Documentation
 
 Apache JMeter
 
 Suitable for graphical test-plan preparation, multiple HTTP requests, concurrent threads and configurable test scenarios.
 
 Documentation
 
 Postman
 
 Suitable for API validation and performance testing using supported performance features.
 
 Documentation
 Supporting tools
 
 Browser Developer Tools, Windows Task Manager, application logs and database monitoring tools may be used to collect additional performance evidence.
 
 Task 2.1 – Justify your selection (Table Style)
 
 Selection factor
	
 
 Explanation
 
 Selected testing tool
	 
 
 Compatibility with the application
	 
 
 Supported testing capabilities
	 
 
 Ability to simulate workloads
	 
 
 Available performance metrics
	 
 
 Reproducibility of tests
	 
 
 Advantages
	 
 
 Limitations
	 
 
 Final justification
	 
 
 You are not required to use all testing tools. Select at least one appropriate performance testing tool that can satisfy the laboratory requirements.
Part 3 – Identify a meaningful integrated workflow 
Task 3.1 – Select the system under test

Identify an important business operation within your Final Project that involves communication between integrated components.
Example workflows

Project concept
	

Possible workflow

Smart Inventory Management
	

Retrieve inventory information and demand indicators

Community Disaster Monitoring
	

Retrieve incidents and integrate environmental information

Agricultural Decision Support
	

Retrieve crop records and generate recommendations

Booking and Reservation System
	

Retrieve available schedules or process a controlled reservation

Student Support System
	

Retrieve student-related information and analytical summaries

Tourism Information System
	

Retrieve destination information and external geographic data

AI-powered application
	

Process an input and retrieve AI-generated results

Business Analytics Dashboard
	

Retrieve and present warehouse-derived analytical information

Task 3.2 – Map the integration dependencies (Put a prompt to give ai top build the Map)
Complete the following table.

Component
	

Role in the workflow
	

Possible performance concern

Frontend / Client
	  	 

Application service
	  	 

Custom API
	  	 

Middleware
	  	 

Operational database
	  	 

External API
	  	 

AI or analytics component, if applicable
	  	 

Testing only an isolated health-check endpoint is insufficient to demonstrate the performance of a meaningful integrated application workflow.


---------------------------------------

Part 4 – Design the performance test plan
Task 4.1 – Establish performance requirements

Before executing your tests, define the performance criteria expected from your application.
Illustrative performance requirements

Metric
	

Example target

Average response time
	

Below 1,000 ms

p95 response time
	

Below 2,000 ms

HTTP error rate
	

Below 1%

Business correctness checks
	

At least 99%

Expected workload
	

10 virtual users

Recovery after stress
	

Application returns to normal operation

These are example targets, not universal requirements. Your group must establish and justify appropriate targets based on the application, business requirements, and available environment.
Task 4.2 – Define workload conditions

The revised Final Project Specifications require performance testing under three load conditions. For SIA101, the following classification is recommended to demonstrate the stress-testing competency of LO2.



Condition 1 – Baseline Test

Establish reference performance under minimal demand.
 

Condition 2 – Load Test

Evaluate whether the application satisfies its expected workload.
 

Condition 3 – Controlled Stress Test

Evaluate application behavior beyond expected demand within approved limits.

A stress test does not necessarily need to cause a complete system failure. The objective is to understand system behavior beyond expected operating conditions.
Task 4.3 – Complete the test plan
 

Test plan component
	

Group response

Test objective
	 

Selected workflow
	 

Target endpoint(s)
	 

Expected business response
	 

Workload justification
	 

Test data
	 

External dependency mode
	 

Performance acceptance criteria
	 

Maximum approved workload
	 

Stopping conditions
	 

Recovery procedure


----------------------------

Part 5 – Execute the performance tests
Task 5.1 – Perform a smoke test

Before applying concurrent workloads, verify that:

    The target application is accessible.

    API responses are correct.

    Authentication works, if applicable.

    Required dependencies are available or appropriately mocked.

    The testing script or configuration works correctly.

    No unexpected errors occur during initial testing.

Do not proceed with measured load tests until the smoke test is successful.
Task 5.2 – Perform the baseline test

Execute the application workflow under minimal workload.

Record the response times, throughput, error rates, correctness checks and resource observations.

This test serves as the reference for subsequent workload comparisons.
Task 5.3 – Perform the expected load test

Increase the workload to the expected operating condition defined in your test plan.

Observe whether the application continues to satisfy its expected response time, throughput, correctness and reliability requirements.

Compare the results against the baseline.
Task 5.4 – Perform the controlled stress test

Gradually increase the workload beyond the anticipated operating condition, without exceeding the approved safety limit.

Observe the application for:

    Increasing response times.

    Declining or plateauing throughput.

    Unexpected error responses.

    Application timeouts.

    Database connection problems.

    Increased CPU or memory utilization.

    Middleware processing delays.

    Dependency failures.

    Incorrect business results.

Record the behavior observed under stress.
Task 5.5 – Verify system recovery

After removing the workload, determine whether the application returns to normal operation.

Execute another smoke test or representative low-workload test.

Check whether the selected workflow remains functional, resources stabilize and no unexpected failures persist.
