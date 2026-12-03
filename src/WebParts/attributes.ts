// -*- coding: utf-8 -*-
/** @module WebParts/attributes */
'use strict'
/* !
    region header
    [Project page](https://tsickert.com/web-component-wrapper)

    Copyright Torben Sickert (info["~at~"]tsickert.com) 16.12.2012

    License
    -------

    This library written by Torben Sickert stands under a creative commons
    naming 4.0 international license.
    See https://creativecommons.org/licenses/by/4.0/deed.de
    endregion
*/
// region imports
import type {
    CompilationResult, EvaluationResult, PlainObject, TemplateFunction
} from 'clientnode'

import type {CallbackScope, PropertyConfiguration} from '../type'
import type Web from '../Web'

import {
    compile,
    copy,
    delimitedToCamelCase,
    evaluate,
    represent,
    UTILITY_SCOPE,
    UTILITY_SCOPE_NAMES
} from 'clientnode'
import {
    any,
    array,
    arrayOf,
    boolean,
    element,
    elementType,
    exact,
    func,
    instanceOf,
    node,
    number,
    object,
    objectOf,
    oneOf,
    oneOfType,
    shape,
    string,
    symbol
} from 'clientnode/property-types'

import {log} from './log'
// endregion
/**
 * Component properties and methods needed to evaluate attribute values.
 */
export type AttributesComponent = Pick<
    Web,
    'forwardEvent' |
    'getPropertyAlias' |
    'hasAttribute' |
    'outputEventNames' |
    'reflectEventToProperties' |
    'self' |
    'setExternalPropertyValue' |
    'setInternalPropertyValue'
>
/**
 * Evaluates the given property value depending on its property definition
 * and registers in a property mapping object.
 * @param component - Component to set the property on.
 * @param attributeName - Name of given value.
 * @param value - Value to evaluate.
 */
export const evaluateStringOrNullAndSetAsProperty = (
    component: AttributesComponent,
    attributeName: string,
    value: null | string
): void => {
    const preEvaluate: boolean = attributeName.startsWith('-')
    const effectiveAttributeName: string = preEvaluate ?
        attributeName.substring(1) :
        attributeName

    let name: string = delimitedToCamelCase(effectiveAttributeName)
    const alias: null | string = component.getPropertyAlias(name)
    if (
        alias &&
        Object.prototype.hasOwnProperty.call(
            component.self.propertyTypes, alias
        )
    )
        name = alias

    if (Object.prototype.hasOwnProperty.call(
        component.self.propertyTypes, name
    )) {
        const type: PropertyConfiguration = component.self.propertyTypes[name]

        if (preEvaluate) {
            if (value) {
                const result: EvaluationResult = evaluate(
                    value, {scope: {...UTILITY_SCOPE}, binding: component}
                )

                if (result.error) {
                    void log.warn(
                        `Failed to process pre-evaluation attribute`,
                        `"${attributeName}": ${result.error}. Will be`,
                        'set to "undefined".'
                    )

                    component.setInternalPropertyValue(name, undefined)
                } else {
                    component.setInternalPropertyValue(name, result.result)
                    component.setExternalPropertyValue(name, result.result)
                }
            }
        } else
            switch (type) {
            case boolean:
            case 'boolean': {
                const booleanValue = ![null, 'false'].includes(value)
                component.setInternalPropertyValue(name, booleanValue)
                component.setExternalPropertyValue(name, booleanValue)

                break
            }
            case func:
            case 'function': {
                let error: null | string = null
                let templateFunction: TemplateFunction | undefined

                const scopeNames = [
                    'data',
                    'event',
                    'firstArgument',
                    'firstParameter',
                    'options'
                ] as const

                if (value) {
                    const result: CompilationResult = compile(
                        value,
                        {
                            scope: (scopeNames as unknown as Array<string>)
                                .concat(
                                    'parameters',
                                    'scope',
                                    UTILITY_SCOPE_NAMES
                                ),
                            execute: true,
                            binding: component
                        }
                    )
                    error = result.error
                    templateFunction = result.templateFunction

                    if (error)
                        void log.warn(
                            'Failed to compile given handler',
                            `"${attributeName}": ${error}.`
                        )
                }

                component.setInternalPropertyValue(
                    name,
                    (...parameters: Array<unknown>): unknown => {
                        if (component.outputEventNames.has(name))
                            void component.reflectEventToProperties(
                                name, parameters
                            )

                        let result: unknown = undefined
                        if (!error) {
                            const scope = {
                                parameters,
                                ...UTILITY_SCOPE
                            } as
                                unknown as
                                CallbackScope
                            for (const name of scopeNames)
                                scope[name] = parameters[0]

                            try {
                                result = templateFunction?.(
                                    ...scopeNames
                                        .map((name) => scope[name]),
                                    parameters,
                                    scope,
                                    ...UTILITY_SCOPE_NAMES
                                        .map((name) => UTILITY_SCOPE[name])
                                )
                            } catch (error) {
                                void log.warn(
                                    'Failed to evaluate function',
                                    `"${attributeName}" with expression`,
                                    `"${value as string}" and scope`,
                                    'variables',
                                    `"${scopeNames.join('", "')}" set to`,
                                    `"${represent(parameters)}":`,
                                    `${error as string}. Set property`,
                                    `to "undefined".`
                                )
                            }
                        }

                        if (!component.self.renderProperties.includes(name))
                            component.forwardEvent(name, parameters)

                        return result
                    }
                )

                if (!error)
                    component.setExternalPropertyValue(name, templateFunction)

                break
            }
            case 'json': {
                if (value) {
                    let evaluated: PlainObject
                    try {
                        evaluated = JSON.parse(value) as PlainObject
                    } catch (error) {
                        void log.warn(
                            'Error occurred during parsing given json',
                            `attribute "${attributeName}":`,
                            represent(error)
                        )

                        break
                    }
                    // NOTE: That both values do have to be avoided.
                    component.setInternalPropertyValue(name, evaluated)
                    component.setExternalPropertyValue(
                        name, copy(evaluated, false, 1)
                    )
                } else {
                    component.setInternalPropertyValue(name, null)
                    component.setExternalPropertyValue(name, null)
                }

                break
            }
            case number:
            case 'number': {
                if (value === null) {
                    component.setInternalPropertyValue(name, value)
                    component.setExternalPropertyValue(name, value)

                    break
                }
                /*
                    NOTE: You should not name this variable "number" since
                    babel gets confused caused by existing module wide
                    property type variable "number".
                */
                let numberValue: number | undefined = parseFloat(value)
                if (isNaN(numberValue))
                    numberValue = undefined

                component.setInternalPropertyValue(name, numberValue)
                component.setExternalPropertyValue(name, numberValue)

                break
            }
            case string:
            case 'string': {
                component.setInternalPropertyValue(name, value)
                component.setExternalPropertyValue(name, value)

                break
            }
            case any:
            case array:
            case arrayOf:
            case element:
            case elementType:
            case instanceOf:
            case node:
            case object:
            case 'object':
            case objectOf:
            case oneOf:
            case oneOfType:
            case shape:
            case exact:
            case symbol:
            default: {
                if (value) {
                    const evaluated: EvaluationResult =
                        evaluate(value, {binding: component})
                    if (evaluated.error) {
                        void log.warn(
                            'Error occurred during processing given',
                            `attribute configuration "${attributeName}":`,
                            evaluated.error
                        )

                        break
                    }
                    // NOTE: That both values do have to be avoided.
                    component.setInternalPropertyValue(name, evaluated.result)
                    component.setExternalPropertyValue(
                        name, copy(evaluated.result, false, 1)
                    )
                } else if (component.hasAttribute(attributeName)) {
                    component.setInternalPropertyValue(name, true)
                    component.setExternalPropertyValue(name, true)
                } else {
                    component.setInternalPropertyValue(name, null)
                    component.setExternalPropertyValue(name, null)
                }

                break
            }
            }
    }
}
